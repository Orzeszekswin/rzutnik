# Rzutnik MaD3D — projection mapping

Własna aplikacja Łukasza (MaD3D) do projection mappingu: zaznaczasz kawałek
ściany (prostokąt, wielokąt, trójkąt, koło), przeciągasz narożniki palcem
i wstawiasz w strefę film, zdjęcie, kolor, napis albo animowany efekt.
Warp perspektywiczny, zapisywane projekty, siatka kalibracyjna, tryb
prezentacji. Telefon pokazuje ten sam obraz co rzutnik (USB-C → HDMI albo
udostępnianie ekranu).

## Aktualizacje w aplikacji

Jak w Muszce: APK zawiera shell startowy i wersję wbudowaną. Nowsza wersja
to jeden plik HTML (`rzutnik-v<wersja>.html`) serwowany z GitHub Pages tego
repo; aplikacja sprawdza `manifest.json`, pobiera paczkę, weryfikuje rozmiar
i SHA-256, zapisuje ją w IndexedDB i po restarcie uruchamia z shella.
Projekty (localStorage) i media (IndexedDB) zostają bez zmian. Uszkodzona
paczka albo nieudany start = automatyczny powrót do wersji wbudowanej.

Manifest: https://orzeszekswin.github.io/rzutnik/manifest.json

## Budowanie

Wymaga JDK 17 i Android SDK build-tools (układ katalogów jak w `build.sh`:
`../jdk-17...`, `../sdk/`, `../debug.keystore`).

```sh
python3 update/build-package.py   # dist/ paczka+manifest, build-assets/ shell+app
bash build.sh                     # APK w build/rzutnik.apk
node test-rzutnik.js              # testy rdzenia (homografia, strefy, projekty)
node test-update.js               # test całej ścieżki aktualizacji
```

Nowa wersja: podbij `APP_VERSION` w `app/assets/index.html`, zbuduj paczkę,
wgraj `rzutnik-v<wersja>.html` i `manifest.json` do repo. Aplikacje u
użytkowników zaktualizują się same z panelu ⚙ → „Sprawdź aktualizacje”.

## Układ

- `app/assets/index.html` — źródło aplikacji (UI + logika)
- `app/assets/core.js` — rdzeń: homografia, strefy, projekty
- `app/assets/update-logic.js` — aktualizator, walidacja paczki, IndexedDB
- `app/assets/shell.html` — szablon shella startowego APK
- `app/src/pl/mad3d/rzutnik/MainActivity.java` — WebView + mostek Androida
- `update/build-package.py` — budowa paczki, manifestu i assetów APK
