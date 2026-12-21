# BeKaPaKa Studio

Studio jest osobną, prywatną aplikacją React/Vite w `studio/`. API `/api/studio/v1` działa w obecnym backendzie. Render i żądania AI (Gemini, Claude, OpenAI) obsługuje `backend/studio/worker.js`. Strona publiczna, panel, modele KALK i CMS zachowują swoje funkcje.

## Uruchomienie lokalne

Wymagane Node 22, PostgreSQL, Python 3.11+ i środowisko backendu z poprawnym `DATABASE_URL` oraz `JWT_SECRET`. Nie kieruj lokalnych testów integracyjnych do produkcji.

1. `npm --prefix backend ci`, `npm --prefix studio ci`.
2. W `backend/`: `npx prisma generate` i `npx prisma migrate deploy`.
3. `python3 -m venv backend/studio/.venv` oraz `backend/studio/.venv/bin/pip install -r backend/studio/renderer/requirements.txt`.
4. Dodaj zmienne z `backend/studio/.env.example` do prywatnego środowiska backendu. `STUDIO_OWNER_ID` to identyfikator istniejącego konta, nie login. Login i hasło pozostają tymi samymi co w panelu. Nie używaj klucza Gemini analiz meczów do Studio.
5. Uruchom backend na porcie 4001 i worker z tym samym środowiskiem. Przykładowo z `backend/`: `node --env-file=.env server.js`, `node --env-file=.env studio/worker.js`.
6. `npm --prefix studio run dev`, otwórz `http://localhost:5174`. Ustaw dokładnie ten sam `STUDIO_ORIGIN`.

Ścieżki `STUDIO_STORAGE_DIR` i `STUDIO_PYTHON` najlepiej podawać jako absolutne. HEIC dekoduje `sips` na macOS lub `heif-convert` na Linuxie, obecny w obrazach Docker. Nieobsługiwany kodek zgłasza czytelny błąd. Wszystkie fotografie są normalizowane do PNG, orientacji EXIF i sRGB; wycięcia zachowują alfę.

## Korzystanie

1. Nowa grafika → konkretny typ publikacji → kompozycja dostępna dla wybranego typu. Katalog ma 38 typów i 60 jawnie zdefiniowanych kompozycji, wyszukiwarkę, kategorie i miniatury. Importuj mecz z wybranego sezonu, zawodnika albo opublikowaną treść CMS. Formularz zachowuje migawkę użytych danych. „Sprawdź zmiany” pokazuje aktualne źródło i różnice; aktualizację zatwierdzasz sam.
2. Uzupełnij datę, miejsce, rywala i treści. Wstęp wolny nie jest dopisywany automatycznie. Live/przerwa wymagają ręcznego wyniku i fazy meczu. Wskaż i potwierdź skład/MVP. Zawodnik może mieć do trzech ręcznie potwierdzonych statystyk meczu lub średnich sezonu. Import osoby nie przenosi niesprecyzowanych sezonowo średnich z cache rosteru. Godzina i dzień tygodnia są liczone w Warszawie.
3. Dodaj materiały w Bibliotece: autor/pochodzenie, osoby, numer stroju, prawa do publikacji i status. Materiał roboczy można oglądać, ale nie eksportować produkcyjnie. Zatwierdzenie obrazu AI jest osobną oceną, obejmującą brak ludzi, znaków i niepożądanych treści.
4. Wybierz układ i osobno kolorystykę stroju. Granat/pomarańcz wymaga potwierdzenia kontekstu stroju B. Format zmienia kompozycję w natywnych wymiarach. Kadr zachowuje proporcje zdjęcia.
5. Oceń podgląd również przy 360 px. Nowe kompozycje 3.0.0 są początkowo `draft`; zatwierdzenie dotyczy konkretnego typu, kompozycji, formatu, stroju, materiału i odcisku implementacji po obejrzeniu aktualnego podglądu. Każdy wybrany format wymaga oceny. W „Marka i partnerzy” można wycofać konkretną kompozycję/format. Dotychczasowe rewizje zachowują renderer historyczny. Przeniesienie projektu tworzy nową rewizję i wymaga ponownej oceny. Stare zatwierdzenia nie odblokowują eksportu nowej kompozycji.
6. Potwierdź dane i wygląd bieżącej rewizji. Potwierdzenie obejmuje również odcisk wybranych materiałów i partnerów; zmiana znaku, praw do zdjęcia lub danych partnera wymaga odświeżenia podglądu i ponownej oceny. Każda edycja unieważnia potwierdzenie. „Sprawdź eksport” wskazuje konkretne pola do poprawy.
7. Generuj paczkę. ZIP zawiera PNG sRGB, opis, globalny tekst alternatywny, mapę tekstów dla slajdów i manifest. Bez oznaczeń AI — patrz [Zakaz oznaczeń AI](#zakaz-oznaczeń-ai). Możesz pobrać pojedyncze pliki. Na telefonie przycisk udostępnienia ZIP korzysta z systemowego share sheet, jeżeli przeglądarka go obsługuje.

Przy konflikcie dwóch urządzeń Studio nie nadpisuje projektu; pokazuje błąd i pozwala wczytać aktualną rewizję. Niezapisane zmiany pozostają w formularzu. Cofanie dotyczy sesji edycji, a przywrócenie historii tworzy nową rewizję. Archiwum nie usuwa projektu. Zduplikuj projekt, aby ponownie edytować materiał z archiwum.

### Logo rywala (reguła M8)

Bez logo grafika meczu pokazuje neutralną tarczę ze skrótem (`opponentShort`). Prawdziwe logo rywala jest dozwolone, gdy dostarczy je lub potwierdzi właściciel (decyzja z 18.10.2026). Edytor → „Mecz” → **Logo rywala**: „Pobierz logo z KALK” (adres z `KalkTeam`/`LeagueTeam.logoUrl`, wyłącznie `https://www.kalk-koszalin.com/storage/…`), „Wgraj logo” albo wybór z biblioteki. Logo to materiał rodzaju `opponent-logo` nazwany jak drużyna w KALK; import i wgranie z edytora zapisują je jako zatwierdzone („nie wymaga zgody”). Nowe publikacje (`projectFromFacts`) same wstawiają `opponentLogoAssetId`, jeśli biblioteka ma zatwierdzone logo tej drużyny (porównanie nazwy bez wielkości liter, akcentów i interpunkcji). Starsze projekty uzupełnia się w edytorze przyciskiem „Użyj logo z biblioteki”.

Renderer 3.0.0 (`render_v3.rival_logo`) rysuje logo bez zmian na płytce ze ściętymi narożnikami w miejscu tarczy: zapowiedź, dzień meczu i tablica wyniku we wszystkich formatach. Płytka przyjmuje jednolite tło JPG (np. jasnoniebieskie GMVT TEAM), a logo z przezroczystością dostaje białą płytkę, więc pozostaje czytelne na ciemnym i jasnym materiale. Logo poniżej 48 px blokuje render. Zmiana logo zmienia odcisk materiałów, więc wymaga nowego podglądu i potwierdzenia rewizji; zatwierdzenie kompozycji nie zależy od logo.

Partnerzy startują jako zestaw do sprawdzenia. Obowiązuje jeden poziom, porządek alfabetyczny i równe pola optyczne. Nieaktualne „POM-PUI” jest zastąpione plakietką aktualnej nazwy. Warunki umowne zapisuje pole uwag; obecny renderer nie interpretuje swobodnego tekstu jako zmiany hierarchii. Nietypowa ekspozycja wymaga osobnego zatwierdzonego szablonu.

## Studio 2 — publikacje (IG / FB / WWW)

Od wydania Studio 2 głównym obiektem jest **publikacja**: jedno zdarzenie (wynik, zapowiedź, MVP, turniej, partner, życie klubu) z wariantami kanałów **Instagram · post**, **Instagram · relacja**, **Facebook** i **Strona bekapaka.pl**. Grafiki pozostają zwykłymi projektami Studio (ten sam renderer, zatwierdzenia i eksport).

- **Schematy (playbooki)** — `backend/studio/publications/playbooks.js`: 28 schematów z typem grafiki, formatami per kanał, terminem względem zdarzenia (`offsetHours`), wymaganymi faktami i opisem „co musi paść”.
- **Fakty** — migawka potwierdzonych, publicznych danych (`factsSchema` w `channels.js`). Z meczu KALK pobierane są wynik, kolejka, sezon i liderzy (`matchFacts`). Teksty — ręczne, ze schematu, AI i od agenta — mogą korzystać wyłącznie z faktów. Każda edycja faktów wymaga ponownego „Potwierdzam fakty”.
- **Teksty ze schematu** — `templates.js`: deterministyczne szkice per kanał bez AI. Nazw drużyn i osób nie odmieniamy („mecz BeKaPaKa – Pantery”). Artykuł WWW korzysta z konwencji `ArticleMarkdown` (linia wyniku, „… w liczbach:”, lista „**Etykieta:** wartość”).
- **Lint marki** — `brand-lint.js`: błędy (forma „Bekapaka”, „BKP”, bilety, brak tekstu alternatywnego) blokują zatwierdzenie; ostrzeżenia (liczby spoza faktów, dom/wyjazd, patos, długi hak IG, brak #BKPK, długość zajawki 140–220) wymagają oceny.
- **Statusy wariantu** — `draft → approved → published` (lub `skipped`). Zatwierdzenie wymaga potwierdzonych faktów, tekstu bez błędów, zatwierdzonej i wyeksportowanej grafiki w danym formacie. Zmiana tekstu, formatu lub grafiki po zatwierdzeniu cofa wariant do roboczego. Opublikowanego wariantu się nie edytuje.
- **Publikacja — etap 1 (ręcznie)**: „Kopiuj tekst”, „Zapisz w Zdjęciach” albo „Paczka ZIP” (foldery `instagram/`, `relacja/`, `facebook/`, `strona/`, PNG z bieżącego eksportu, teksty, manifest), potem „Oznacz jako opublikowane” z opcjonalnym linkiem. Etapy 2–3 (szkic w Strapi, Meta Graph API) są zaplanowane osobno.
- **Hashtagi** — Ustawienia. Domyślnie tylko `#BKPK` (jedyny hashtag z księgi marki); pozostałe to propozycje do decyzji klubu.
- **Pulpit i kalendarz** — podpowiedzi brakujących zapowiedzi/wyników z terminarza KALK (aktywny sezon), wpisy z 7 dni, kalendarz miesięczny z przeciąganiem terminów (czas Europe/Warsaw).

### Sponsorzy pod postami na Facebooku

Każdy post na Facebooka ma stopkę „Dziękujemy naszym partnerom:” z listy bekapaka.pl/sponsorzy, z każdym partnerem w osobnym wierszu (jedno źródło: `site/lib/data/sponsors.ts`, udostępniane przez `GET /api/sponsors` strony). Studio pobiera listę (`backend/studio/publications/sponsors.js`, cache 10 min, przy chwilowej awarii strony ostatnia znana lista) i wstawia stopkę w tekstach ze schematu i z AI — model nie wymienia sponsorów. Stopka trafia do podglądu, „Kopiuj tekst” i `facebook/post.txt`; brak stopki blokuje akceptację (kontrola marki). W zakładce Facebook lista „Oznacz sponsorów” prowadzi do profili sponsorów (`facebookUrl` w liście strony): partnerów z profilem należy oznaczyć, wpisując na Facebooku „@” i wybierając właściwą stronę. Sam wklejony tekst nie tworzy oznaczeń. Pozostali partnerzy pozostają na liście jako nazwy; brak adresu profilu w danych nie oznacza, że partner nie ma Facebooka.

### Teksty AI i agent (Studio 2, etap 2)

- **Biblioteka promptów** — `backend/studio/publications/prompts.js` (`PROMPT_VERSION`): zasady marki (prompt systemowy) i instrukcje kanałów. Ten sam tekst trafia do Gemini, na stronę Studio „Schematy i prompty”, do agenta (`get_prompts`) i do [docs/studio-content-system.md](./studio-content-system.md), generowanego przez `node scripts/studio/export-prompts.mjs` (test pilnuje aktualności). Każda zmiana tekstu wymaga podbicia wersji.
- **Teksty AI** — „Teksty AI” / „Zaproponuj AI” w publikacji. Wymagają potwierdzonych faktów i klucza API dostawcy wybranego modelu (patrz „AI i koszty”). Zadanie `ai-copy` w kolejce AI workera: rezerwacja najgorszego przypadku modelu (domyślny Gemini 3.5 Flash: 0,072 USD), odpowiedź w schemacie JSON walidowana kontraktami kanałów; niepoprawna nie jest stosowana częściowo. Identyczny prompt, fakty i model są zwracane z `StudioCopyCache` bez kosztu. Propozycje nie zapisują się same — właściciel stosuje je per kanał (`copyOrigin: ai`, zapisana wersja promptu) i dalej obowiązuje kontrola marki oraz zatwierdzenie.
- **Agent przez MCP** — `/api/studio/v1/mcp` (Streamable HTTP bez sesji, tylko POST), token Bearer z Ustawień (patrz [security-rotation.md](./security-rotation.md#9-tokeny-agenta-studio-mcp)). Narzędzia: `list_playbooks`, `get_prompts`, `list_publications`, `get_publication`, `schematic_copy`, `create_publication`, `propose_copy` (tylko kanały robocze; zapis z `actor: agent` w historii), `schedule_publication`, zadania AI (`list_ai_tasks`, `prepare_ai_task`, `submit_ai_task_result`) oraz — z zakresem `panel-ai` — `list_seasons`, `list_panel_analyses`, `get_panel_analysis`. Pełna lista i konfiguracja Claude Code / Claude Desktop: [studio-content-system.md](./studio-content-system.md), [ai-engine.md](./ai-engine.md). Brak narzędzi do potwierdzania faktów, zatwierdzania, publikacji, paczek i ustawień.
- **Kontrola marki 1.1.0** — dodatkowo ostrzega, gdy dzień tygodnia w tekście nie zgadza się z datą w faktach.

### Strona bekapaka.pl przez CMS (Studio 2, etap 3)

- Wariant „Strona” publikacji ma przyciski **Utwórz/Odśwież szkic na stronie**, **Podgląd na bekapaka.pl** i — po zatwierdzeniu — **Opublikuj na stronie** (`backend/studio/publications/website.js`).
- Szkic: okładka z bieżącego eksportu grafiki (format wariantu 16:9 lub 4:5, zawsze `imageFit: contain` — grafika z tekstem nie jest przycinana), opublikowany rekord `media-record` (alt, autor „BeKaPaKa Studio · źródła zdjęć”, zgoda z manifestu eksportu — bez niego strona ukrywa okładkę), `news-post` z tytułem, adresem, zajawką, treścią, tagami i datą wydarzenia. Ponowny zapis aktualizuje ten sam dokument i nie wysyła okładki drugi raz, jeśli plik się nie zmienił.
- **Strapi 5 REST bez `?status=draft` publikuje od razu.** Writer wysyła `status=draft` przy każdym tworzeniu i aktualizacji; publikuje wyłącznie jawne `PUT …?status=published` po zatwierdzeniu wariantu. Test `studio.website.integration.test.js` pilnuje tej zasady i jednej operacji naraz na wariant.
- Podgląd to ten sam mechanizm co przycisk podglądu w CMS (`/api/preview` strony, tryb draft). Publikacja ustawia `publishedAtCustom`, wywołuje rewalidację strony (`SITE_REVALIDATE_SECRET`/`PREVIEW_SECRET`; bez niej strona odświeży się w ok. 60 s) i oznacza wariant jako opublikowany z adresem artykułu. Opublikowanego artykułu Studio już nie nadpisuje — poprawki w CMS.
- Konfiguracja: `STUDIO_CMS_WRITE_TOKEN` (patrz [security-rotation.md](./security-rotation.md#10-token-zapisu-cms-dla-studio-studio_cms_write_token)), `STUDIO_SITE_URL`, `STUDIO_SITE_PREVIEW_SECRET` (z `PREVIEW_SECRET`). Bez tokenu wariant strony działa jak w etapie 1 (paczka i „Oznacz jako opublikowane”).

Dane: tabele `StudioPublication`, `StudioPublicationItem`, `StudioPublishEvent` (audyt), `StudioSetting` — migracja addytywna `20261008120000_studio_publications`. Moduły `channels.js`, `playbooks.js`, `templates.js`, `brand-lint.js`, `texts.js` są izomorficzne: frontend importuje je przez `studio/src/lib/publications.ts`, więc szkic zaakceptowany w przeglądarce przechodzi te same kontrole na serwerze. Nie są objęte odciskiem `design-manifest.json`.

## Wzorzec publikacji pomeczowej

Wzorcem jest zaakceptowana przez właściciela publikacja BeKaPaKa – GMVT TEAM 56:54 (18.10.2026). Fakty i teksty leżą w `backend/tests/fixtures/studio-reference/gmvt-2026-10-18.*`, a `studio.reference-pattern.test.js` pilnuje, żeby generator schematyczny trzymał tę strukturę i żeby kontrola marki przyjmowała teksty wzorcowe bez ostrzeżeń.

- **Facebook:** minirelacja 1500–2600 znaków (limit pola 3000).
  - Kolejność: „🏀 wynik”, hasło z 🔥, lead z kątem meczu, przebieg w kolejności zdarzeń, „dlaczego” z linią 💪, „🎯 Nasi liderzy:” z liniami 🏀, lider rywala, blok 📅/🆚/📍/🎟️ i „📲 Pełna relacja… 👇”.
  - Bez Markdown. Lista partnerów idzie w polu `sponsors`.
- **Instagram:** ta sama struktura w skrócie, „link w bio” i „Przesuń…”, gdy grafik jest kilka.
- **Strona:**
  - Kolejność: lead, linia wyniku, „- **Kwarty:** a | b | c | d” i „- **Do przerwy:**”, potem sekcje „Przebieg meczu”, „Walka na tablicach i punkty po stratach”, „Wyróżniający się zawodnicy”, „Mecz w danych”, „Statystyki naszych zawodników” i „Następny mecz”.
  - „Mecz w danych” zawsze jako lista: strona nie wyświetla tabel Markdown (`ArticleMarkdown` bez remark-gfm).
- **Kontrola marki:**
  - limit emoji zależy od kanału (IG post 15, FB 20, relacja 2, strona 0);
  - procenty z jednym miejscem po przecinku wyliczone z par „celne/oddane” w faktach są dozwolone, podobnie jak stała „6,75 m”;
  - dzień tygodnia następnego meczu nie jest błędem.
- **Grafiki (komplet):** „Wynik meczu” tworzy trzy grafiki.
  - Okładka: `final` w kompozycji „Plakat” (feed, story, landscape) z nadtytułem kolejki, dwiema liczbami meczu (najdłuższa seria i największa przewaga w statystykach) i kwartami w story.
  - Liderzy: `leaders` na papierze, czyli trzech najlepszych strzelców i najlepszy zbierający spoza nich, z jednostką, szczegółem i numerem.
  - „Klucz do wygranej” (po porażce „Mecz w liczbach”): `team-stats` na papierze, cztery porównania z największą przewagą BeKaPaKa, kolumny BKPK i skrót rywala.
  - Post IG i FB niosą cały komplet (`extra` w playbooku, `extraProjectIds` w kanale; karuzela lub album, w paczce ZIP pliki `01-…`, `02-…`, `03-…`). Relacja i strona używają okładki.
  - Treść wypełnia `publications/match-graphics.js` z potwierdzonych faktów (`facts.report`). Grafika, której fakty nie wypełnią (brak statystyk z KALK), nie powstaje.
  - Zatwierdzenie kanału wymaga zatwierdzenia i eksportu każdej grafiki kompletu.
- **Siatka:** kontrola monotonności (sekcja „Siatka”, ostrzeżenia i „Akceptuję powtórzenie” przy zatwierdzaniu).
- Przecięcie liter tylko w krótkich nagłówkach; wynik i liczby nigdy nie są przecinane.

## Marka i renderer

`backend/studio/brand/manifest.json` wersjonuje tokeny, fonty OFL, znaki 2.0, faktury, toolkit i rejestr partnerów. Import `python3 scripts/studio/import-brand.py '<ścieżka repo marki>'` kopiuje tylko dozwolone źródła. Produkcja nie odczytuje ścieżek na Macu. Zmiana źródeł marki wymaga nowego `BRAND_VERSION` w kontraktach i manifeście importu; zmiana kompozycji wymaga nowej wersji szablonu, a zmiana silnika — `RENDERER_VERSION`. Nie podmieniaj plików pod już zatwierdzoną wersją. Import nie obejmuje danych demonstracyjnych ani zdjęć zawodników.

`renderer/render.py` przyjmuje JSON projektu. Typografia jest konwertowana do krzywych; Sharp tworzy PNG z profilem ICC sRGB. Kontrola obejmuje kolizje, pola ochronne, minima fontów i znaków, marginesy oraz strefę bezpieczną relacji (bieżące 3.0.0: y=250–1670, historyczne: 260–1600). Przepełnienie jest błędem, nigdy cichym pomniejszeniem poniżej minimum. Render eksportu ponownie sprawdza dopuszczenie materiałów. Układy mają własne geometrie i paginację; terminarz w kwadracie/poziomie mieści mniej pozycji na planszy niż post/story. „Aktualność” w poziomie jest okładką artykułu WWW: etykieta i data, tytuł do 3 wierszy (myślnik otwiera nowy wiersz), opis do 3 wierszy, duża godzina z halą i „Wstęp wolny”, pełny herb po prawej; za długi tekst blokuje render. Papier w poziomie jest kadrowany bez czarnych krawędzi, a paski stopki kończą się nad logotypem. Zapowiedź meczu ma też wariant WWW z grafiką meczową 16:9.

## Biblioteka publikacji 2.0.0

Oprócz meczów, składów, zawodników, turniejów, relacji, partnerów i informacji katalog obejmuje statystyki drużyny i zawodnika, liderów meczu (również remisy), tabelę ligi, kolejkę, sezon oraz urodziny, treningi, kulisy, cytaty, jubileusze, zaproszenia i komunikaty. Typ publikacji, kompozycja i stroje A/B są osobnymi ustawieniami. Zmiana kompozycji zachowuje dane, kadr i wybrane zasoby. Wszystkie typy obsługują post 1080×1350 i Story 1080×1920; rodziny z dotychczasowymi dodatkowymi formatami zachowują kwadrat i poziom. Podgląd telefonu nadal rozdziela ekran urządzenia od mastera Story 9:16. Zapis pojedynczego PNG do Zdjęć i pobieranie ZIP pozostają dostępne.

Statystyki korzystają wyłącznie z istniejących publicznych danych KALK. Identyfikacja meczu obejmuje sezon, a migawka zawodnika/liderów zachowuje wybrany kontekst podczas aktualizacji źródła. Brak liczby nie daje zera; sumy zespołu powstają wyłącznie z kompletnych wartości zawodników i są opisane. Tabela i podsumowania zachowują kontekst meczu/sezonu. Korekty są lokalne dla projektu. Formularze klubowe są ręczne; nie importują prywatnych notatek ani frekwencji treningowej.

Kontrakty nowych projektów mają opcjonalne `postType`, `visualStyle`, `designVersion`; starsze payloady nie otrzymują nowych pól. Nowe wersje zatwierdzeń są zapisane w istniejącej tabeli StudioTemplate pod kluczem zawierającym `3.0.0`, typ, kompozycję, format, SHA implementacji, strój i materiał; zmiana nie wymaga migracji SQL. Manifest eksportu zawiera te same wersje. Renderer `render_v3.py` odtwarza jawne kompozycje; dispatcher starszych projektów jest zachowany. `node scripts/studio/verify-design.mjs` kontroluje integralność wydania.

Miniatury są ilustracyjne i nie stanowią zatwierdzenia ani źródła danych projektu. Regeneracja: `node scripts/studio/generate-catalog.mjs` (z głównego katalogu, po zainstalowaniu backendu i środowiska Python). Korzystają z materiału marki zamiast fikcyjnych fotografii ludzi. Test `test_catalog.py` sprawdza wszystkie typy/kompozycje/formaty, różnice geometrii i paginację; testy API sprawdzają izolację zatwierdzeń oraz eksport nowej wersji. Podgląd i eksport nadal używają tego samego renderera.

## AI i koszty

Studio obsługuje trzech dostawców: **Google Gemini**, **Anthropic Claude** i **OpenAI**. Klucze API właściciel wkleja w **Ustawienia → Klucze API i modele** (`backend/studio/providers/`):

- Klucz jest szyfrowany AES-256-GCM kluczem serwera `STUDIO_SECRETS_KEY` (32 bajty base64, wspólny dla backendu i workera) i zapisywany w `StudioSecret`. Do przeglądarki wracają tylko dostawca, 4 ostatnie znaki i wynik testu („Sprawdź połączenie” listuje modele — bezpłatnie). Bez `STUDIO_SECRETS_KEY` zapis kluczy w Studio jest wyłączony.
- Zapasowo działają klucze ze środowiska serwera: `STUDIO_GEMINI_API_KEY`, `STUDIO_ANTHROPIC_API_KEY`, `STUDIO_OPENAI_API_KEY`. Klucz zapisany w Studio ma pierwszeństwo.
- **Model per zadanie**: teksty publikacji (`copy`), opis i alt grafiki (`text`), tła AI (`image`). Przy generowaniu można jednorazowo wybrać inny model. Tła tworzą tylko modele obrazowe Gemini. Domyślnie: Gemini 3.5 Flash i Gemini 3.1 Flash Image (lub `STUDIO_AI_TEXT_MODEL` / `STUDIO_AI_IMAGE_MODEL`).
- **Katalog** `providers/catalog.js` (`CATALOG_VERSION`, ceny standardowe USD za 1M tokenów, źródła i data weryfikacji w komentarzu). Model bez ceny nie może być użyty. **Własne modele tekstowe**: identyfikator z API dostawcy i ceny wpisane przez właściciela — budżet liczy rezerwację z tych cen (`pricingVersion: custom/…`).

Budżet jest wspólny dla wszystkich dostawców i ograniczony do maksymalnie 10 USD miesięcznie (`STUDIO_AI_BUDGET_USD` może go obniżyć). Przed każdym wywołaniem rezerwowany jest najgorszy przypadek wybranego modelu: wejście = limit bajtów zadania / 2 tokeny, wyjście = limit tokenów zadania (teksty publikacji 24 KB / 6000, opis 16 KB / 2000, tło 4 KB / 4096 + 1,5 × cena obrazu 2K). Ceny modelu są kopiowane do zadania, więc późniejsza zmiana własnego modelu nie zmienia kosztu zadania w kolejce. Ustawienia pokazują maksymalny koszt jednego wywołania każdego modelu. Rezerwacje korzystają z transakcyjnej blokady PostgreSQL.

Rozliczenie: poprawna odpowiedź — według zużycia tokenów zgłoszonego przez dostawcę (nie więcej niż rezerwacja). Odpowiedź ucięta, odmowa lub niezgodna z kontraktem — zadanie `failed`, koszt według zgłoszonego zużycia (bez zużycia: pełna rezerwacja). Brak klucza lub nieczytelny klucz w workerze — nic nie zostało wysłane, rezerwacja zwolniona (`released`). Timeout lub zerwane połączenie — `uncertain`, pełna rezerwacja zostaje. Żadne wywołanie nie jest ponawiane automatycznie. Sprawdzenie i ewentualne uwolnienie niepewnej rezerwacji wymaga potwierdzenia rachunku dostawcy przez administratora; UI nie ma przycisku omijania limitu.

Tekst AI otrzymuje wyłącznie białą listę pól z potwierdzonej rewizji: publiczne informacje wpisane do materiału. Nie pobiera notatek trenera, analiz, scoutingu ani danych logowania. Użytkownik powinien wpisywać w pola publikacyjne wyłącznie treści publiczne. Tła mają trzy zamknięte tryby: faktura, pusty parkiet, martwa natura. Zdjęcia ludzi nie są wysyłane ani edytowane przez AI. Wyniki obrazu startują jako niezatwierdzone zasoby i zapisują prompt/model/datę/koszt. Brak API nie blokuje edytora i eksportów.

## Produkcja na VPS

Przed operacjami przeczytaj runbook VPS, optymalizację, rotację sekretów, scraping, plan analiz AI i Docker deploy. W checkoutcie brak `VPS-dane/README.md`; nie zastępuj go domysłami o dostępie. MOYA pozostaje poza zakresem.

1. Ustal właściciela i odczytaj ID konta bez haseł/tokenów. Na VPS ustaw prywatnie `STUDIO_OWNER_ID`, `STUDIO_CMS_TOKEN` (Strapi read-only, nie Admin/MCP), `STUDIO_SECRETS_KEY` (`openssl rand -base64 32`; klucze API dostawców właściciel wpisuje potem w Studio) oraz budżet. Backend musi mieć `STUDIO_ORIGIN=https://studio.bekapaka.pl`.
2. Sprawdź RAM ≥ 1,5 GiB wolnej, dysk <75%, wolny localhost:8083, działające backupy DB. Dodaj rekord DNS A Studio do istniejącego IP VPS.
3. CI `.github/workflows/studio.yml` sprawdza API, PostgreSQL, renderer i aplikację, buduje obrazy `studio:<SHA>` i `studio-worker:<SHA>`. Istniejący pipeline wdraża backend z migracjami addytywnymi. Te same SHA muszą być użyte razem. Studio nie jest uruchamiane zwykłym deployem (profil Compose `studio`); job `studio` w „Deploy to VPS” wykrywa, że Studio zostało w tyle, i kończy się błędem z poleceniem `deploy.sh` albo — przy zmiennej repozytorium `STUDIO_AUTO_DEPLOY=true` — sam wdraża Studio. Szczegóły: [docker-deploy.md](./docker-deploy.md#studio-studiobekapakapl).
4. Przenieś zweryfikowane skrypty i Compose na VPS z czystego checkoutu zgodnie z zasadami repo, bez zwykłego `git pull` w starym checkoutcie po przepisaniu historii. `scripts/studio/deploy.sh <pełne SHA>` sprawdza właściciela, obraz backendu, port i zdrowie. Aktualizuje wyłącznie dwie usługi Studio, a po pozytywnej kontroli zdrowia zapisuje `BKPK_STUDIO_IMAGE_TAG=<SHA>` w `.env` (zwykłe `docker compose up` nie cofnie wtedy wydania).
5. Dopisz wyłącznie blok `scripts/studio/Caddyfile.studio` do Caddy, zachowując wszystkie istniejące hosty. Najpierw `caddy validate`, później reload, następnie test HTTPS/login/pobrania. Nie zmieniaj hostów ani portów MOYA.
6. Worker: 1 CPU / 1 GiB RAM, dwie niezależne kolejki (jeden render i jedno AI jednocześnie), bez publicznego portu. Health check monitoruje aktualność heartbeat workera. Frontend: localhost:8083, 128 MiB. Pliki: prywatny `data/studio`, prawa 0700, bez mapowania przez serwer statyczny. Pobrania są autoryzowane i sprawdzają termin ważności.
7. Zapisz `BKPK_STUDIO_IMAGE_TAG=<SHA>` w prywatnym `.env`, by ręczny compose zachował wydanie. Rollback dwóch obrazów Studio używa poprzedniego SHA i `up --no-deps` dla tych usług; nie cofa migracji. Nie usuwaj obrazów rollbacku przed odbiorem. Zmiana właściciela odbiera dostęp poprzednim sesjom.

## Biblioteka teł

Wersjonowany prywatny pakiet `backend/studio/backgrounds/` zawiera dziewięć ilustracji AI: farbę, papier, parkiet i trzy ujęcia linii boiska. Manifest przechowuje prompt, datę, SHA256 oraz początkową decyzję publikacyjną: sześć zaakceptowanych teł i trzy propozycje hali do oceny. Hala jest ilustracją ogólną, nie fotografią KOSiR. Generacja odbyła się poza Gemini Studio; nie obciąża jego licznika, a koszt zewnętrznego dostawcy jest nieznany.

`node studio/import-backgrounds.js` w katalogu backendu importuje pakiet wyłącznie dla skonfigurowanego `STUDIO_OWNER_ID`. Skrypt deployu Studio uruchamia ten import po sprawdzeniu właściciela i SHA backendu. Weryfikacja plików poprzedza zapis; blokada PostgreSQL i porównanie hashy zapobiegają duplikatom. Kolejne wydanie nie przywraca wycofanych materiałów ani nie zmienia decyzji użytkownika. Pliki wynikowe pozostają w prywatnym storage i są pobierane przez dotychczasowe autoryzowane endpointy. Pakiet nie zmienia kompozycji, formatów ani eksportera.

## Backup i odtworzenie

`backup.sh` tworzy pełny dump PostgreSQL (także obecne statystyki), niezmienne pliki źródłowe Studio, manifest marki i SHA256SUMS. Wymaga `rsync`, praw do Dockera i katalogu backupu. Stopuje tylko worker na czas spójnej kopii; API może zapisywać pliki, dlatego pliki są synchronizowane przed i po migawce DB. Backup nie obejmuje plików sesyjnych podglądów/eksportów — odtwarza się je z projektu. Na obecnym VPS użyj jednostek `studio-backup.service` i `studio-backup.timer` (systemd, bo host nie ma demona cron). `backup.cron` jest alternatywą dla hosta z cron. Zainstaluj timer po pierwszym odbiorze. Przechowuj kopię poza VPS.

Test odtworzenia przeprowadź w osobnej bazie i katalogu, z osobnym backendem/workerem na lokalnych portach. Zweryfikuj SHA256SUMS, `pg_restore --list`, odtwórz dump bez kierowania go do produkcyjnej bazy, przywróć źródła i uruchom eksport jednej zatwierdzonej rewizji. Porównaj hash PNG i dane w manifeście. Pomocnik: `STUDIO_RESTORE_DATABASE_URL=<osobna odtworzona baza> STUDIO_STORAGE_DIR=<osobny katalog odtworzonych plików> STUDIO_PYTHON=<python renderera> node scripts/studio/restore-check.mjs`. Odmawia użycia tego samego URL co `DATABASE_URL` i porównuje dwa rendery projektu z odtworzonej bazy. Nigdy nie odtwarzaj całego dumpu do produkcji tylko po to, by odzyskać pojedynczy projekt.

Worker usuwa podglądy po 24 h i paczki po 30 dniach. Rekord projektu, rewizje, manifesty eksportów, potwierdzenia i źródła pozostają. Wygasłe linki zwracają 404. Eksport można wykonać ponownie. Restart odzyskuje render; AI z przerwaną odpowiedzią otrzymuje `uncertain` i zachowuje rezerwację.

## Weryfikacja

### Podgląd publikacji

W edytorze i na pełnym ekranie dostępne są tryby **Grafika**, **Instagram** i **Facebook**. Relacje pokazują pasek postępu, profil i dolne kontrolki na pliku 9:16; posty mają ramkę feedu z opisem wpisanym w projekcie. To symulacja interfejsu telefonu — kontrolki platform mogą się różnić między wersjami aplikacji. Nakładki są wyłącznie warstwą przeglądarki: nie zmieniają projektu, nie uruchamiają renderowania i nie trafiają do PNG ani ZIP.

Przełącznik **Strefy bezpieczne** pokazuje dla relacji obszar informacji z pakietu marki: x=72–1008, y=250–1670 dla bieżących kompozycji 3.0.0: górne i dolne 250 px (pasek konta, pasek odpowiedzi) zostają bez tekstu, znaków i ważnych elementów. Relacja pokazuje kompozycję posta wyśrodkowaną w tym pasie (przesunięcie 285 px), bez skalowania; tło i zdjęcia na całą planszę nadal wypełniają 1080×1920 (decyzja właściciela z 21.12.2026 po relacji wyniku z 20.12.2026, zastępuje układ y=260–1848 z 04.10.2026). Historyczne renderery zachowują y=260–1600. W rendererze 1.0.5 zapowiedź 9:16 ma znaki obok siebie, wspólną linię nazw i osobny rozkład nagłówka, dużej godziny oraz miejsca; wynik 9:16 ma osobne pozycje znaków, tablicy i wyniku. Wersja renderera uczestniczy w potwierdzeniu wyglądu, więc po zmianie kompozycji potrzebny jest nowy podgląd i potwierdzenie rewizji.

- Backend: `npm --prefix backend test -- --run`.
- Pełna integracja: osobna baza po migracjach, `STUDIO_TEST_DATABASE_URL=<URL testowej bazy> DATABASE_URL=<ten sam URL> npm --prefix backend test -- --run tests/unit/studio.integration.test.js`.
- Renderer: `backend/studio/.venv/bin/python -m unittest discover -s backend/studio/renderer -p 'test_*.py'`.
- Studio: `npm --prefix studio test` i `npm --prefix studio run build`.

Przed produkcyjnym odbiorem pozostaje rzeczywisty pilotaż: co najmniej dziewięć materiałów ocenionych przez właściciela, ocena wspólnego feedu, fizyczny Safari iOS / Chrome Android (HEIC i share sheet), rzeczywiste wywołanie osobno rozliczanego Gemini, pomiar RAM workera oraz test odtworzenia na VPS. Testy automatyczne i podgląd przeglądarkowy nie zastępują tych decyzji.

## Zakaz oznaczeń AI

Decyzja właściciela: publikowane materiały **nigdy** nie zawierają napisów ani dopisków o AI.

- Grafiki: stopka to zawsze „BEKAPAKA BOBOLICE” (w podglądzie „PODGLĄD ROBOCZY”), także gdy tło pochodzi z generatora AI.
- Teksty: opisy Instagram/Facebook, relacje, teksty alternatywne, artykuły na bekapaka.pl i paczka ZIP — bez zdań typu „Ilustracja tła wygenerowana przy użyciu AI” i bez pliku `oznaczenie-ai.txt`.
- Prompty (`prompts.js`, `report-prompt.js`): model nie wspomina o AI ani o tym, jak powstały grafika lub tekst.
- Wewnętrzne dane (`provenance`, `origin`, etykieta „Ilustracja AI · wymaga oceny” w bibliotece) zostają tylko w panelu i manifeście — nie trafiają do publikacji.
- Strażnik: `backend/tests/unit/studio.no-ai-labels.test.js`; reguła agentów: `.cursor/rules/no-ai-labels.mdc` i [AGENTS.md](../AGENTS.md).

Zmiana wyłącznie na wyraźną prośbę właściciela.
