#!/usr/bin/env python3
"""Buduje zaszyfrowana paczke aktualizacyjna Rzutnika + shell i app do APK.

Paczka na hostingu to loader AES-GCM z zaszyfrowana aplikacja w srodku
(bez czytelnych zrodel), zgodny z walidacja starego aktualizatora 1.1
(APP_VERSION, id="view", marker RzutnikCore, skladnia skryptu).
Manifest podpisany ECDSA prywatnym kluczem aktualizacji (lokalnie).
"""
import argparse, base64, hashlib, json, os, re, secrets, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, "app", "assets")


def read(path):
    return open(path, encoding="utf-8").read()


def build_app():
    html = read(os.path.join(ASSETS, "index.html"))
    core = read(os.path.join(ASSETS, "core.js"))
    logic = read(os.path.join(ASSETS, "update-logic.js"))
    logic = logic.split('if(typeof module!=="undefined"')[0].rstrip()
    assert '<script src="core.js"></script>' in html
    assert '<script src="update-logic.js"></script>' in html
    html = html.replace('<script src="core.js"></script>',
                        "<script>\n" + core + "\n</script>", 1)
    html = html.replace('<script src="update-logic.js"></script>',
                        "<script>\n" + logic + "\n</script>", 1)
    version = re.search(r'APP_VERSION="([0-9]+\.[0-9]+\.[0-9]+)"', html).group(1)
    assert 'id="view"' in html and "RzutnikCore" in html
    assert "document.write" not in html
    assert 'src="core.js"' not in html and 'src="update-logic.js"' not in html
    return html, version


def encrypt_package(app_html, version):
    key = secrets.token_bytes(32)
    iv = secrets.token_bytes(12)
    node = r"""
const crypto=require('crypto');
let inp='';process.stdin.on('data',d=>inp+=d);process.stdin.on('end',()=>{
 const [keyB64,ivB64,plainB64]=inp.trim().split('\n');
 const c=crypto.createCipheriv('aes-256-gcm',Buffer.from(keyB64,'base64'),Buffer.from(ivB64,'base64'));
 const enc=Buffer.concat([c.update(Buffer.from(plainB64,'base64')),c.final(),c.getAuthTag()]);
 process.stdout.write(enc.toString('base64'));
});"""
    inp = "\n".join([base64.b64encode(key).decode(), base64.b64encode(iv).decode(),
                     base64.b64encode(app_html.encode("utf-8")).decode()])
    enc_b64 = subprocess.run(["node", "-e", node], input=inp, capture_output=True,
                             text=True, check=True).stdout.strip()
    mask = secrets.token_bytes(32)
    masked = bytes(k ^ m for k, m in zip(key, mask))
    # klucz pocięty, zamaskowany i odwrócony kawałkami (obfuskacja, nie sekret)
    chunks = [masked[i:i+8][::-1] for i in range(0, 32, 8)]
    def arr(bs):
        return "[" + ",".join(str(b) for b in bs) + "]"
    loader = """<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#070714;color:#c9c2ff;
font-family:system-ui,sans-serif}#m{position:fixed;inset:0;display:flex;
align-items:center;justify-content:center;font-size:44px}</style></head>
<body><div id="view"></div><div id="m">📽️</div>
<script>
"use strict";
const APP_VERSION="__VERSION__";/*RzutnikCore*/
const _a=[__CHUNKS__],_b=__MASK__,_c="__IV__",_d="__DATA__";
function _k(){const o=[];for(const c of _a)o.push(...c.slice().reverse());
 return new Uint8Array(o.map((v,i)=>v^_b[i]));}
function _u(s){const b=atob(s),o=new Uint8Array(b.length);
 for(let i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o;}
(async()=>{try{
 const key=await crypto.subtle.importKey("raw",_k(),{name:"AES-GCM"},false,["decrypt"]);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:_u(_c)},key,_u(_d));
 const html=new TextDecoder().decode(plain);
 const f=document.createElement("iframe");
 f.setAttribute("allow","camera; microphone; autoplay; fullscreen");
 f.style.cssText="position:fixed;inset:0;width:100%;height:100%;border:0;background:#000";
 f.srcdoc=html;document.body.appendChild(f);
 /* Watchdog shella patrzy na TO okno (loader), a aplikacja ustawia flagi
    startu w swoim zagniezdzonym oknie - lustrujemy je w gore, inaczej
    shell po 20 s kasuje dobra paczke i robi petle aktualizacji. */
 window.__rzutnikAlive=true;
 const mirror=setInterval(()=>{try{const w=f.contentWindow;if(!w)return;
  if(w.__rzutnikAlive)window.__rzutnikAlive=true;
  if(w.__rzutnikBooted){window.__rzutnikBooted=true;clearInterval(mirror);}
 }catch(e){}},200);
 setTimeout(()=>clearInterval(mirror),120000);
 f.addEventListener("load",()=>{const m=document.getElementById("m");if(m)m.remove();});
}catch(e){document.getElementById("m").textContent="⚠️";}})();
</script></body></html>
"""
    loader = (loader.replace("__VERSION__", version)
              .replace("__CHUNKS__", ",".join(arr(c) for c in chunks))
              .replace("__MASK__", arr(mask))
              .replace("__IV__", base64.b64encode(iv).decode())
              .replace("__DATA__", enc_b64))
    return loader


def build_shell(version):
    shell = read(os.path.join(ASSETS, "shell.html"))
    logic = read(os.path.join(ASSETS, "update-logic.js"))
    logic = logic.split('if(typeof module!=="undefined"')[0].rstrip()
    assert "/* __UPDATE_LOGIC__ */" in shell
    shell = shell.replace("/* __UPDATE_LOGIC__ */", logic, 1)
    shell = shell.replace("__BUNDLED_VERSION__", version, 1)
    assert "__UPDATE_LOGIC__" not in shell and "__BUNDLED_VERSION__" not in shell
    assert "document.write" not in shell
    return shell


def sign_manifest(version, url, sha256, size):
    gen = os.path.join(ROOT, "GENERATOR-KLUCZY-PRYWATNY.py")
    out = subprocess.run([sys.executable, gen, "sign-manifest", version, url,
                          sha256, str(size)], capture_output=True, text=True,
                         check=True).stdout.strip()
    assert re.fullmatch(r"[0-9a-f]{128}", out), out
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "dist"))
    ap.add_argument("--assets-out", default=os.path.join(ROOT, "build-assets"))
    ap.add_argument("--base-url", default="https://orzeszekswin.github.io/rzutnik/")
    a = ap.parse_args()
    base = a.base_url if a.base_url.endswith("/") else a.base_url + "/"

    app, version = build_app()
    pkg_name = "rzutnik-v%s.html" % version
    data = encrypt_package(app, version).encode("utf-8")
    url = base + pkg_name
    sha = hashlib.sha256(data).hexdigest()
    manifest = {
        "version": version,
        "url": url,
        "sha256": sha,
        "size": len(data),
        "notes": "Rzutnik MaD3D %s: kreator, obrysy z kamery, materialy, aktywacja." % version,
        "signature": sign_manifest(version, url, sha, len(data)),
    }
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.assets_out, exist_ok=True)
    open(os.path.join(a.out, pkg_name), "wb").write(data)
    open(os.path.join(a.out, "manifest.json"), "w", encoding="utf-8").write(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    open(os.path.join(a.assets_out, "app.html"), "wb").write(data)
    open(os.path.join(a.assets_out, "index.html"), "w", encoding="utf-8").write(
        build_shell(version))
    print("wersja:", version)
    print("paczka (zaszyfrowana):", pkg_name, len(data), "B")
    print("sha256:", sha)
    print("manifest podpisany ECDSA")


if __name__ == "__main__":
    main()
