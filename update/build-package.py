#!/usr/bin/env python3
"""Buduje paczke aktualizacyjna Rzutnika + shell i app do APK.

Uzycie:
  python3 update/build-package.py [--out dist] [--assets-out build-assets]
      [--base-url https://orzeszekswin.github.io/rzutnik/]

Wynik:
  dist/rzutnik-v<wersja>.html   paczka na hosting (jeden plik HTML)
  dist/manifest.json            {version,url,sha256,size,notes} na hosting
  build-assets/index.html       shell startowy APK
  build-assets/app.html         wersja wbudowana APK (ta sama co paczka)
Zrodlo aplikacji: app/assets/index.html + core.js + update-logic.js
(wbudowywane w jeden plik; APP_VERSION w index.html jest zrodlem wersji).
"""
import argparse, hashlib, json, os, re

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
    assert "document.write" not in html, "aplikacja nie moze wstrzykiwac HTML"
    assert 'src="core.js"' not in html and 'src="update-logic.js"' not in html
    return html, version


def build_shell(version):
    shell = read(os.path.join(ASSETS, "shell.html"))
    logic = read(os.path.join(ASSETS, "update-logic.js"))
    logic = logic.split('if(typeof module!=="undefined"')[0].rstrip()
    assert "/* __UPDATE_LOGIC__ */" in shell
    shell = shell.replace("/* __UPDATE_LOGIC__ */", logic, 1)
    shell = shell.replace("__BUNDLED_VERSION__", version, 1)
    assert "__UPDATE_LOGIC__" not in shell and "__BUNDLED_VERSION__" not in shell
    assert "document.write" not in shell
    assert 'location.replace(BUNDLED_APP_URL)' in shell
    return shell


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "dist"))
    ap.add_argument("--assets-out", default=os.path.join(ROOT, "build-assets"))
    ap.add_argument("--base-url", default="https://orzeszekswin.github.io/rzutnik/")
    a = ap.parse_args()
    base = a.base_url if a.base_url.endswith("/") else a.base_url + "/"

    app, version = build_app()
    pkg_name = "rzutnik-v%s.html" % version
    data = app.encode("utf-8")
    manifest = {
        "version": version,
        "url": base + pkg_name,
        "sha256": hashlib.sha256(data).hexdigest(),
        "size": len(data),
        "notes": "Rzutnik MaD3D %s: aktualizacje w aplikacji, media trwale w telefonie." % version,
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
    print("paczka:", pkg_name, len(data), "B")
    print("sha256:", manifest["sha256"])
    print("manifest:", base + "manifest.json", "->", manifest["url"])


if __name__ == "__main__":
    main()
