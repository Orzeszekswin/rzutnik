# Rzutnik MaD3D — projection mapping

Własna aplikacja Łukasza (MaD3D) do projection mappingu. Wersja 2.0.7:
debiloodporny kreator z głosem (START → podłącz rzutnik → zdjęcie ściany
kamerą → automatyczne wykrywanie obrysów drzwi/okien/ramek → okno →
treść → prezentacja), biblioteka gotowych materiałów zapętlonych
(kominek, deszcz na szybie, akwarium, zorza, fajerwerki i inne, kategorie
Przytulne/Pogoda/Natura/Impreza), układy kilku okien, warp perspektywiczny,
zapisywane projekty i media, siatka kalibracyjna, tryb prezentacji.
Telefon pokazuje ten sam obraz co rzutnik (USB-C → HDMI albo
udostępnianie ekranu). Kamera widzi ścianę z innego miejsca niż rzutnik,
więc zdjęcie ściany jest podkładem, a narożniki poprawia się palcem.

Aktywacja per instalacja (INST-XXXX-XXXX, klucz ECDSA P-256: właściciel
bezterminowy, testerzy tygodniowy). Paczka aktualizacji zaszyfrowana
AES-GCM (bez czytelnych źródeł na hostingu), manifest podpisany ECDSA.
Prywatne klucze i generator tylko lokalnie (PRYWATNY-*, .gitignore),
nigdy w repo/APK/paczce.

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
node test-2.0.js                  # detekcja obrysow + uklady
node test-update.js               # test całej ścieżki aktualizacji
```

Nowa wersja: podbij `APP_VERSION` w `app/assets/index.html`, zbuduj paczkę,
wgraj `rzutnik-v<wersja>.html`, potem `manifest.json` do repo. Aplikacja
sama aktualizuje się przy uruchomieniu (jak Skaner), bez dotykania
przycisku, także z ekranu aktywacji, z dużym komunikatem postępu; brak
sieci albo uszkodzona paczka = działa dalej na obecnej wersji, a ta sama
wersja jest próbowna automatycznie tylko raz (bez pętli). Duża zielona
karta „Aktualizuj teraz” zostaje do ręcznej próby. Stara 1.1 pokazywała tylko komunikat „panel ⚙ → Sprawdź
aktualizacje” bez przycisku — stamtąd: ⚙ Strefa / projekt → na dole
„🔄 Sprawdź aktualizacje”.

Okna: zaznaczone okno ma duże przyciski 👁 Ukryj/Pokaż i 🗑 Usuń okno
(przy oknie i w dolnym pasku), listę 📋 Okna z okiem i koszem przy każdym
oknie oraz menu po długim przytrzymaniu okna. Ukryte okno nie świeci
w prezentacji, ale zostaje w projekcie; usunięcie ma Cofnij.

Aktywacja przyjmuje klucz wklejony z całą wiadomością (wyciąga token
RZ2-...), a błąd pokazuje, ile znaków wklejono (cały klucz: 106 znaków,
132 z myślnikami). Weryfikacja ma zapasową implementację JS, gdy
WebCrypto w WebView zwróci false.

## Układ

- `app/assets/index.html` — źródło aplikacji (UI + logika)
- `app/assets/core.js` — rdzeń: homografia, strefy, projekty
- `app/assets/update-logic.js` — aktualizator, walidacja paczki, IndexedDB
- `app/assets/shell.html` — szablon shella startowego APK
- `app/src/pl/mad3d/rzutnik/MainActivity.java` — WebView + mostek Androida
- `update/build-package.py` — budowa paczki, manifestu i assetów APK

Sceny i oś czasu (⏱ Sceny): zakładki scen, każda scena to układ okien
z materiałami i czasem trwania (suwak, 10 s / 30 s / 1 min / własny),
kolejność przeciąganiem zakładki, duplikowanie/usuwanie scen, płynne
przenikanie, zapętlenie, odtwarzaj/pauza; prezentacja gra sceny sama.
Sceny zapisują się w projekcie.

Mała Nova ✨ — dziecko Novy w aplikacji (offline, nic nie wysyła):
prowadzi głosem, podpowiada następny krok, proponuje układ okien
z obrysów zdjęcia ściany, materiały do pory dnia/nastroju, poprawki
jasności/krycia pod jasność ściany i jednym dotknięciem „Ułóż mi pokaz”
układa oś czasu. Nic nie zmienia bez zatwierdzenia; da się ją wyciszyć
i wyłączyć (Pomoc → ✨ Mała Nova włącza z powrotem).

Układ 2.0.6 (po zrzutach Łukasza z telefonu w poziomie): jeden panel naraz.
Dolny pasek to jeden przewijany w bok rząd z Małą Novą w środku, przyciski
Ukryj/Usuń/Lista okien mieszkają w panelu strefy, panel jest przewijany
i zamykany przyciskiem ✕ Zamknij (w pionie dolna szuflada), a obszar roboczy
kurczy się obok/nad panelem i nad paskiem, więc okno nie chowa się pod UI.
Ekran główny jest przewijany, kafelki w całości, START widoczny.

2.0.7 naprawia petle aktualizacji z 2.0.6: paczka to loader z aplikacja
w zagniezdzonym iframe, a watchdog shella patrzyl tylko na okno loadera,
wiec po 20 s kasowal dobra paczke, wracal do wbudowanej wersji i ta znowu
sie aktualizowala (prezentacja wygladala, jakby wylaczala aplikacje).
Loader lustruje flagi startu (__rzutnikAlive/__rzutnikBooted) do swojego
okna, aplikacja ustawia je tez w oknach nadrzednych, watchdog shella
szuka ich rekurencyjnie, a znacznik proby auto-aktualizacji nie jest
kasowany po udanym starcie (fallback pokazuje karte recznej proby
zamiast petli). Poprawka dziala takze na starym shellu z APK 2.0.5.
