# Raport QA — Etap 5: Watchers (`add-watchers-crud`)

- **Data testu:** 2026-12-30
- **Zakres:** `QA-04`–`QA-05` (manualno-eksploracyjna weryfikacja na żywo w przeglądarce Chromium)
- **Środowisko:**
  - Node.js `v24.24.0`, npm `11.21.3`
  - PostgreSQL (`alert-cenowy-postgres`, Docker, port `127.0.0.1:5432`, status `healthy`)
  - Backend `@alert-cenowy/api`: `http://localhost:3000` (proxy Vite `/api`), Swagger UI `http://localhost:3000/api/docs`
  - Frontend `@alert-cenowy/web`: `http://localhost:5173`
  - Przeglądarka: Chromium (Playwright `1.66.1`, headless, viewporty `1280×900` oraz `375×812`)
- **Werdykt końcowy QA:** **`PASS`** (brak defektów blokujących; zidentyfikowano 1 średnią uwagę UX do dokumentacji Swagger oraz drobne uwagi copy/a11y do rozważenia podczas code review)

---

## 1. Tabela pokrycia scenariuszy

| # | Scenariusz | Werdykt | Dowód | Uwagi |
|---|---|---|---|---|
| 1 | Dashboard z profilem, kartą statusu API/DB (brak regresji) oraz empty state Watchers (brak „Etap 5 — wkrótce”) | **PASS** | [01-dashboard-empty-state.png](./test-evidence/01-dashboard-empty-state.png) | Widoczne dane konta, karta `OK — system sprawny` / `Połączona (up)`, sekcja `Twoje alerty` z przyciskiem `Dodaj pierwszy alert`, brak tekstu „Etap 5 — wkrótce”, brak poziomego scrolla na `1280×900`. |
| 2 | Dialog tworzenia alertu — tryb „Fraza i ceny” (`OLX`), domyślna sekcja AI (`75`/`45`, analiza zdjęć wyłączona) | **PASS** | [02b-create-dialog-olx-ai-defaults.png](./test-evidence/02b-create-dialog-olx-ai-defaults.png) | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` ustawione. Domyślne wartości: próg dopasowania `75`, próg przeglądu `45`, checkbox analizy zdjęć odznaczony z opisem, że klasyfikacja domyślnie analizuje wyłącznie opis ogłoszenia. |
| 3 | Dialog tworzenia alertu — walidacja po stronie klienta (blokuje wysłanie HTTP) | **PASS** | [02-create-dialog-olx-validation.png](./test-evidence/02-create-dialog-olx-validation.png) | Dla pustej nazwy, za krótkiej frazy (`"a"`), `minPrice > maxPrice` (`2500 > 1000`) i `aiReviewThreshold > aiMatchThreshold` (`80 > 40`) wysłano `0` żądań `POST /api/watchers`. Wyświetlono 4 czytelne komunikaty `role="alert"` z `aria-invalid="true"` (`name`, `query`, `maxPrice`, `aiReviewThreshold`) i `aria-describedby`. |
| 4 | Dialog tworzenia alertu — tryb „Gotowy link” (`VINTED`), odrzucenie złej domeny i `http://` | **PASS** | [03-create-dialog-vinted-url.png](./test-evidence/03-create-dialog-vinted-url.png) | Widoczna podpowiedź `vinted.pl / www.vinted.pl`. Próba zapisu `https://www.olx.pl/oferty/q-kurtka/` oraz `http://www.vinted.pl/catalog?search_text=kurtka` dla platformy `VINTED` zablokowana po stronie klienta (dialog pozostał otwarty z komunikatem błędu). Utworzenie poprawnego alertu z wymaganiami AI, progami `80`/`50` i włączoną analizą zdjęć zakończone sukcesem. |
| 5 | Lista alertów z dwoma alertami (`OLX` i `VINTED`), aktywny i wstrzymany status, przełącznik `isActive` | **PASS** | [04-watchers-list-active-and-paused.png](./test-evidence/04-watchers-list-active-and-paused.png) | Obie karty prezentują platformę i status tekstem (nie tylko kolorem), tryb wyszukiwania, progi AI, status analizy zdjęć i wymagania tekstowe. Przełącznik `role="switch"` zmienił status `Kurtka zimowa Columbia` na `Wstrzymany` (`aria-checked="false"`), wyświetlono baner `role="status"`. |
| 6 | Bezpieczeństwo linku `searchUrl` (`target="_blank" rel="noopener noreferrer"`) | **PASS** | [04-watchers-list-active-and-paused.png](./test-evidence/04-watchers-list-active-and-paused.png) | Klikalny link `https://www.vinted.pl/...` posiada atrybuty `target="_blank"` oraz `rel="noopener noreferrer"`. |
| 7 | Filtrowanie listy po platformie i statusie, empty state po filtrach i „Wyczyść filtry” | **PASS** | [05-watchers-filtered.png](./test-evidence/05-watchers-filtered.png), [05b-watchers-filtered-empty.png](./test-evidence/05b-watchers-filtered-empty.png) | Filtr `OLX` + `Aktywne` wyświetlił wyłącznie `iPhone 13 128GB`. Kombinacja `OLX` + `Wstrzymane` pokazała czytelny stan pusty po filtrach; kliknięcie `Wyczyść filtry` przywróciło oba alerty. |
| 8 | Edycja alertu ze zmianą trybu (`query` → `searchUrl`) i trwałość po odświeżeniu strony | **PASS** | [06-delete-confirmation-dialog.png](./test-evidence/06-delete-confirmation-dialog.png) (widoczny zaktualizowany link OLX w tle) | Żądanie `PATCH /api/watchers/:id` wysłało jawne `query: null`, `minPrice: null`, `maxPrice: null` oraz nowy `searchUrl` (`https://www.olx.pl/oferty/q-iphone-13-128gb/?search%5Border%5D=created_at:desc`). Po `page.reload()` zmiana pozostała utrwalona w PostgreSQL. |
| 9 | Dialog potwierdzenia usunięcia alertu, anulowanie (`Escape` / `Anuluj`) i potwierdzone usunięcie (`204`) | **PASS** | [06-delete-confirmation-dialog.png](./test-evidence/06-delete-confirmation-dialog.png) | Otwarcie klawiszem `Enter`, fokus początkowo na bezpiecznym przycisku `Anuluj`. `Escape` zamknął dialog bez wysyłania `DELETE`. Potwierdzenie przyciskiem `Usuń alert` usunęło `iPhone 13 128GB` z listy (`Kurtka zimowa Columbia` pozostała nienaruszona). |
| 10 | Nawigacja klawiaturą (`Tab`, `Enter`, `Escape`) i przywracanie fokusu | **PASS** | [02b-create-dialog-olx-ai-defaults.png](./test-evidence/02b-create-dialog-olx-ai-defaults.png), [06-delete-confirmation-dialog.png](./test-evidence/06-delete-confirmation-dialog.png) | `Escape` zamyka `WatcherFormDialog` i zwraca fokus na przycisk `Dodaj pierwszy alert`. W `DeleteWatcherDialog` `Enter` otwiera dialog, `Tab` przenosi fokus z `Anuluj` na `Usuń alert`, `Escape` zamyka bez usunięcia. Widoczny pierścień `focus-visible`. |
| 11 | Widok mobilny `375×812` (lista i formularz bez poziomego scrolla) | **PASS** | [07-mobile-375x812.png](./test-evidence/07-mobile-375x812.png), [07b-mobile-375x812-dialog.png](./test-evidence/07b-mobile-375x812-dialog.png) | `scrollWidth === innerWidth` (`375/375`) zarówno dla listy alertów z długimi `searchUrl` (`break-all`), jak i dla otwartego dialogu `Dodaj alert`. Filtry i przyciski są czytelne i dostępne. |
| 12 | Izolacja kont A/B (UI po wylogowaniu i rejestracji B w tej samej karcie + API `404`) | **PASS** | [09-account-b-isolation.png](./test-evidence/09-account-b-isolation.png) | Po wylogowaniu Użytkownika A i rejestracji Użytkownika B w tej samej karcie B widzi wyłącznie pusty stan (`Nie masz jeszcze żadnych alertów`), bez alertu `Kurtka zimowa Columbia`. Próby `GET`/`PATCH`/`DELETE /api/watchers/<idA>` tokenem B zwróciły kolejno `404`/`404`/`404`. |
| 13 | Swagger UI `/api/docs` i `/api/docs-json` — rozwinięty tag `watchers` (język angielski) | **WARN** | [08-swagger-watchers.png](./test-evidence/08-swagger-watchers.png) | Tag `watchers` i wszystkie 5 operacji (`POST`/`GET /api/watchers`, `GET`/`PATCH`/`DELETE /api/watchers/{id}`) są obecne, zabezpieczone `bearer` i opisane wyłącznie po angielsku (`0` polskich znaków diakrytycznych). **Uwaga UX:** automatycznie wygenerowany przykład JSON dla `POST /api/watchers` zawiera jednocześnie `query`, `searchUrl`, `minPrice` i `maxPrice` (patrz defekt #1 poniżej). |
| 14 | Błędy konsoli (`console.error`), `pageerror` i nieoczekiwane błędy sieci | **PASS** | Logi z przebiegu Playwright | `0` błędów `pageerror`, `0` nieoczekiwanych błędów `4xx`/`5xx`. Jedyny wpis `console.error` to oczekiwane `401 Unauthorized` dla `POST /api/auth/refresh` podczas pierwszego wejścia niezalogowanego użytkownika na `/register`. |

---

## 2. Wykryte uwagi UX / a11y / dokumentacji (nieblokujące)

1. **[WARN — Dokumentacja Swagger / DX] Niepoprawny łączony przykład JSON dla `POST /api/watchers` i odpowiedzi `201`**
   - **Gdzie:** [08-swagger-watchers.png](./test-evidence/08-swagger-watchers.png), Swagger UI `/api/docs` → `watchers` → `POST /api/watchers`.
   - **Opis:** Swagger składa przykładowe wartości z `@ApiProperty` poszczególnych pól w jeden obiekt zawierający jednocześnie `query: "iphone 13"`, `searchUrl: "https://www.olx.pl/oferty/q-iphone-13/"`, `minPrice: 1200` oraz `maxPrice: 2200`. Kliknięcie „Try it out” → „Execute” bez ręcznego usunięcia pól z drugiego trybu zwróci `400 Bad Request`.
   - **Rekomendacja:** dodać jawne `examples` w `@ApiBody` (np. osobno dla trybu `query` i `searchUrl`) oraz ustawić `example: null` dla `searchUrl` w `WatcherResponseDto`.

2. **[Niski — a11y] Brak pułapki fokusu (`focus trap`) wewnątrz modali**
   - **Gdzie:** `WatcherFormDialog.tsx` oraz `DeleteWatcherDialog.tsx`.
   - **Opis:** Zastosowano poprawny fokus początkowy, zamykanie klawiszem `Escape` oraz przywracanie fokusu po zamknięciu, jednak wielokrotne naciśnięcie `Tab` nie zawija fokusu wewnątrz aktywnego dialogu i może wyprowadzić fokus pod tło modala (`backdrop`).
   - **Rekomendacja:** rozważyć dodanie lekkiego *focus trapa* lub atrybutu `inert` na tle strony w kolejnej iteracji.

3. **[Niski — UX] Chwilowe blokowanie `<select>` filtrów podczas pobierania nowej kombinacji filtrów**
   - **Gdzie:** `WatchersSection.tsx` (`disabled={watchersQuery.isPending}`).
   - **Opis:** Każda nowa kombinacja filtrów tworzy nowy klucz cache TanStack Query bez `placeholderData`, przez co `isPending` na ułamek sekundy blokuje oba pola `<select>` filtrów (może to zrywać fokus podczas szybkiej nawigacji strzałkami z klawiatury).
   - **Rekomendacja:** rozważyć `placeholderData: keepPreviousData` albo pozostawienie filtrów aktywnych podczas ładowania.

4. **[Niski — Copy / UI polish]**
   - **Nieaktualny podtytuł Dashboardu i rejestracji:** `dashboard.subtitle` nadal wspomina o „nadchodzących funkcjach Alertu Cenowego”, a `auth.register.subtitle` o „przyszłych alertach cenowych OLX i Vinted”.
   - **Nadpisanie koloru przycisku „Wyczyść filtry” w pasku filtrów:** na [05-watchers-filtered.png](./test-evidence/05-watchers-filtered.png) klasa `text-blue-700` przekazana do `<Button variant="ghost">` w `WatcherFilters.tsx` przegrywa z klasą `text-slate-700` z wariantu `ghost` (przycisk jest czytelny, ale szary zamiast niebieskiego).
   - **Powtórzenie słowa „domyślnie” i brak separatora tysięcy w cenach:** w `form.aiSectionDescription` pojawia się dwukrotnie „domyślnie”; kwoty (`10000000 zł`, `1200–2200 zł`) nie mają separatora tysięcy.
   - **Drobna asymetria na `375px`:** na [07-mobile-375x812.png](./test-evidence/07-mobile-375x812.png) wiersz przycisków karty z dłuższym statusem „Wstrzymany” łamie się na dwie linie, podczas gdy przy „Aktywny” mieści się w jednej linii (w pełni czytelne i poprawne funkcjonalnie).
   - **Wysokość modala `WatcherFormDialog` na `1280×900`:** przyciski „Anuluj” / „Zapisz alert” znajdują się poniżej zagięcia i wymagają przewinięcia wewnątrz modala (zachowanie poprawne i intuicyjne, ale warto wiedzieć o ewentualnym `sticky` footerze w przyszłości).

*(Uwaga diagnostyczna ze skryptu QA: podczas pierwszej próby przejścia `/login` → `/register` w skrypcie Playwright `page.waitForURL('/register')` rozwiązał się na 1 klatkę przed podpięciem nowego `<RegisterPage />`, przez co e-mail trafił do formularza logowania — potwierdzono, że po poprawnym zaczekaniu na nagłówek `Utwórz konto` izolacja A/B działa w 100% stabilnie.)*

---

## 3. Lista dowodów testowych (`test-evidence/`)

- [01-dashboard-empty-state.png](./test-evidence/01-dashboard-empty-state.png) — Dashboard, profil, karta statusu API/DB oraz pusty stan Watchers.
- [02-create-dialog-olx-validation.png](./test-evidence/02-create-dialog-olx-validation.png) — Dialog tworzenia (`OLX`, tryb „Fraza i ceny”): błędy walidacji klienta i sekcja AI (analiza zdjęć wyłączona).
- [02b-create-dialog-olx-ai-defaults.png](./test-evidence/02b-create-dialog-olx-ai-defaults.png) — Dialog tworzenia (`OLX`): nagłówek, tryb wyszukiwania i domyślne progi AI `75` / `45`.
- [03-create-dialog-vinted-url.png](./test-evidence/03-create-dialog-vinted-url.png) — Dialog tworzenia (`VINTED`, tryb „Gotowy link”) z wymaganiami AI, progami `80` / `50` i włączoną analizą zdjęć.
- [04-watchers-list-active-and-paused.png](./test-evidence/04-watchers-list-active-and-paused.png) — Lista z dwoma alertami (`Vinted` wstrzymany, `OLX` aktywny) i komunikatem `role="status"`.
- [05-watchers-filtered.png](./test-evidence/05-watchers-filtered.png) — Lista przefiltrowana (`OLX` + `Aktywne`).
- [05b-watchers-filtered-empty.png](./test-evidence/05b-watchers-filtered-empty.png) — Stan pusty po zastosowaniu filtrów (`OLX` + `Wstrzymane`) z przyciskiem „Wyczyść filtry”.
- [06-delete-confirmation-dialog.png](./test-evidence/06-delete-confirmation-dialog.png) — Dialog potwierdzenia usunięcia alertu (fokus na `Anuluj`, w tle `iPhone 13 128GB` po edycji na tryb `searchUrl`).
- [07-mobile-375x812.png](./test-evidence/07-mobile-375x812.png) — Widok mobilny `375×812` z dwoma alertami i długimi URL-ami bez poziomego scrolla.
- [07b-mobile-375x812-dialog.png](./test-evidence/07b-mobile-375x812-dialog.png) — Widok mobilny `375×812` z otwartym dialogiem `Dodaj alert`.
- [08-swagger-watchers.png](./test-evidence/08-swagger-watchers.png) — Swagger UI `/api/docs` z rozwiniętym tagiem `watchers` i operacją `POST /api/watchers` (opisy po angielsku).
- [09-account-b-isolation.png](./test-evidence/09-account-b-isolation.png) — Dashboard Użytkownika B potwierdzający izolację danych (brak alertów Użytkownika A).

---

## 4. Sprzątanie środowiska

- Tymczasowe procesy serwerów developerskich (`@alert-cenowy/api`, `@alert-cenowy/web`) zostały zatrzymane; zweryfikowano, że porty **`3000`** i **`5173`** są wolne (`ss -tlnp`).
- Wszystkie tymczasowe konta testowe (`qa-%@example.com`) zostały usunięte z PostgreSQL; weryfikacja `SELECT email FROM users WHERE email LIKE 'qa-%@example.com'` zwróciła **`0` rekordów**.
- Kod produkcyjny (`apps/`, `packages/`), `tasks.md` oraz historia Git nie były modyfikowane; w repozytorium nie pozostawiono tymczasowych skryptów.

---

## 5. Rekomendacja gotowości do code review

**GOTOWE DO CODE REVIEW (`PASS`).** Wszystkie scenariusze funkcjonalne, bezpieczeństwa (izolacja multi-tenant UI+API `404`, walidacja URL/domen, `target="_blank" rel="noopener noreferrer"`), responsywności (`375×812` i `1280×900`) oraz angielskiej dokumentacji Swagger przeszły pozytywnie bez defektów blokujących. Podczas przeglądu kodu warto rozważyć poprawienie łączonego przykładu w `@ApiBody` / `WatcherResponseDto` dla Swagger UI (`WARN` #1) oraz opcjonalne drobne poprawki a11y/UX z sekcji 2.
