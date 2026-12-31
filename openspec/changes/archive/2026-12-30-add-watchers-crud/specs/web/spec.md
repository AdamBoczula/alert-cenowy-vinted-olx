# Web — Delta Spec

Delta względem bazowej specyfikacji [openspec/specs/web/spec.md](../../../../specs/web/spec.md).

## MODIFIED

### REQ-WEB-10: Moduł zarządzania alertami (Watchers) na Dashboardzie (`/`)
Zastępuje dotychczasową sekcję placeholder (`WatchersPlaceholder.tsx`) na chronionym Dashboardzie (`/`) pełnym, responsywnym i dostępnym modułem zarządzania alertami cenowymi (`Watchers`) w języku polskim (`i18next`), komunikującym się z REST API (`/api/watchers`) poprzez istniejącego `apiClient` i `@tanstack/react-query`.

Moduł udostępnia:
- nagłówek sekcji z przyciskiem „Dodaj alert”,
- filtry listy (platforma: Wszystkie / OLX / Vinted; status: Wszystkie / Aktywne / Wstrzymane),
- listę alertów użytkownika z czytelną prezentacją nazwy, platformy, trybu wyszukiwania (`query` + zakres cen lub skrócony/klikalny `searchUrl`), podsumowania ustawień AI (progi pewności, wskaźnik analizy zdjęć, skrócone wymagania tekstowe jeśli ustawione), przełącznika aktywności `isActive` oraz akcji „Edytuj” i „Usuń”,
- obsługę stanów: ładowanie, stan pusty (oddzielny dla braku jakichkolwiek alertów i braku wyników po zastosowaniu filtrów), błąd pobierania z przyciskiem „Spróbuj ponownie”,
- formularz tworzenia i edycji alertu (np. modal/panel) oraz dedykowany dialog potwierdzenia usunięcia (bez natywnych `window.confirm` / `window.alert`).

Nie wyświetla fałszywych rekordów ogłoszeń ani danych z Etapu 8 (`Listing` / `PriceHistory`).

#### Scenariusz: Zastąpienie placeholdera realnym modułem Watchers na Dashboardzie
- **GIVEN** zalogowany użytkownik otwiera Dashboard `/`
- **WHEN** strona zakończy ładowanie danych
- **THEN** w miejscu dawnego placeholdera widoczny jest moduł „Twoje alerty” z przyciskiem „Dodaj alert”, filtrami i listą alertów pobraną z `GET /api/watchers`
- **AND** w interfejsie nie ma już tekstu „Etap 5 — wkrótce”

---

## ADDED

### REQ-WEB-13: Wyświetlanie listy alertów, filtrowanie i izolacja cache
Moduł Watchers pobiera listę alertów przez `GET /api/watchers` (z opcjonalnymi query params `platform` i `isActive`) z wykorzystaniem `@tanstack/react-query`.
- Klucz cache zawiera identyfikator użytkownika (`user.id`) oraz aktywne filtry, aby uniemożliwić wyciek danych między kontami.
- Przy wylogowaniu lub błędzie odświeżenia sesji cache Watchers jest czyszczony razem z resztą prywatnego cache TanStack Query (zgodnie z `REQ-WEB-07` i `REQ-WEB-08`).
- Gdy serwer zwróci `401 Unauthorized` (np. wygasły `accessToken`), żądania `/api/watchers` korzystają z istniejącego mechanizmu *single-flight refresh* w `apiClient`.

#### Scenariusz: Stan pusty dla nowego użytkownika bez alertów
- **GIVEN** zalogowany użytkownik nie posiada żadnego alertu (`GET /api/watchers` zwraca `[]`)
- **WHEN** przegląda sekcję „Twoje alerty” na Dashboardzie `/`
- **THEN** widzi czytelny stan pusty po polsku z zachętą i przyciskiem „Dodaj pierwszy alert” (który otwiera formularz tworzenia)

#### Scenariusz: Filtrowanie listy i brak wyników dla wybranego filtra
- **GIVEN** użytkownik ma wyłącznie aktywne alerty `OLX`
- **WHEN** wybiera filtr platformy `VINTED`
- **THEN** aplikacja wywołuje `GET /api/watchers?platform=VINTED`
- **AND** wyświetla komunikat o braku alertów spełniających kryteria filtrowania wraz z możliwością wyczyszczenia filtrów

#### Scenariusz: Błąd pobierania listy alertów i ponowienie próby
- **GIVEN** `GET /api/watchers` kończy się błędem sieciowym lub `5xx`
- **WHEN** Dashboard renderuje sekcję Watchers
- **THEN** widoczny jest czytelny komunikat błędu po polsku (`role="alert"`) oraz przycisk „Spróbuj ponownie”, który ponawia zapytanie
- **AND** pozostałe sekcje Dashboardu (profil użytkownika, karta statusu API/DB) pozostają w pełni sprawne

#### Scenariusz: Izolacja cache listy alertów przy przełączeniu konta
- **GIVEN** Użytkownik A widział swoje alerty na `/` i kliknął „Wyloguj”
- **WHEN** w tej samej karcie loguje się Użytkownik B
- **THEN** Użytkownik B nigdy nie widzi alertów Użytkownika A (nawet chwilowo podczas ładowania)

---

### REQ-WEB-14: Formularz tworzenia i edycji alertu (`POST /api/watchers`, `PATCH /api/watchers/:id`)
Formularz tworzenia i edycji alertu wykorzystuje `@tanstack/react-form` oraz wyłącznie stałe i helpery walidacyjne z `@alert-cenowy/shared`.
- Użytkownik wybiera:
  - nazwę alertu (`name`),
  - platformę (`OLX` lub `VINTED`),
  - **tryb wyszukiwania** (jawny przełącznik radiowy / zakładki):
    - **Fraza i ceny:** pola `query`, opcjonalnie `minPrice`, `maxPrice`,
    - **Gotowy link:** pole `searchUrl` z podpowiedzią wymaganej domeny (`https://www.olx.pl/...` lub `https://www.vinted.pl/...`),
  - opcjonalną sekcję konfiguracji AI: `aiRequirements`, `aiMatchThreshold` (domyślnie `75`), `aiReviewThreshold` (domyślnie `45`), `aiAnalyzeImages` (domyślnie wyłączony),
  - status aktywności `isActive` (domyślnie włączony przy tworzeniu).
- Walidacja po stronie klienta dokładnie odzwierciedla reguły z `REQ-WATCHERS-03` i `REQ-WATCHERS-06` (w tym sprawdzenie `minPrice <= maxPrice`, `aiReviewThreshold <= aiMatchThreshold`, zgodności `searchUrl` z wybraną platformą).
- Podczas przełączenia trybu wyszukiwania w trybie edycji (z `query` na `searchUrl` lub odwrotnie) aplikacja wysyła w `PATCH` jawne `null` dla pól należących do poprzedniego trybu (np. `query: null, minPrice: null, maxPrice: null`), aby stan wynikowy przeszedł walidację backendu.
- Podczas zapisu przycisk zatwierdzania jest zablokowany (ochrona przed podwójnym wysłaniem).
- Po sukcesie (`201`/`200`): formularz się zamyka, lista alertów odświeża się automatycznie (unieważnienie cache TanStack Query), a użytkownik otrzymuje czytelne potwierdzenie (np. komunikat `role="status"`).
- Błędy z API (`400`, `404`, błąd sieci/`5xx`) są mapowane na zrozumiałe komunikaty po polsku w `role="alert"`; formularz pozostaje otwarty, aby użytkownik nie stracił wpisanych danych.

#### Scenariusz: Poprawne utworzenie alertu w trybie frazy
- **GIVEN** zalogowany użytkownik otworzył formularz „Dodaj alert”
- **WHEN** wpisuje nazwę „Laptop Dell”, wybiera platformę `OLX`, tryb „Fraza i ceny”, frazę „dell latitude”, ceny `1000`–`2500` i klika „Zapisz alert”
- **THEN** aplikacja wysyła `POST /api/watchers` z poprawnym payloadem (bez pól `searchUrl`)
- **AND** po `201 Created` zamyka formularz i nowy alert pojawia się na liście

#### Scenariusz: Poprawne utworzenie alertu w trybie gotowego linku z konfiguracją AI
- **GIVEN** zalogowany użytkownik otworzył formularz „Dodaj alert”
- **WHEN** wpisuje nazwę „Buty New Balance”, wybiera `VINTED`, tryb „Gotowy link”, wkleja `https://www.vinted.pl/catalog?search_text=new%20balance`, wpisuje wymagania AI, ustawia progi `80` / `50`, włącza analizę zdjęć i wysyła formularz
- **THEN** aplikacja wysyła `POST /api/watchers` z `searchUrl` (bez `query`, `minPrice`, `maxPrice`) oraz wartościami AI
- **AND** po `201 Created` nowy alert jest widoczny na liście wraz z informacją o aktywnej analizie zdjęć

#### Scenariusz: Walidacja po stronie klienta blokuje niepoprawne dane
- **GIVEN** użytkownik wypełnia formularz alertu
- **WHEN** wprowadza `minPrice > maxPrice`, **lub** `aiReviewThreshold > aiMatchThreshold`, **lub** link `olx.pl` dla platformy `VINTED`, **lub** link `http://`
- **THEN** żądanie HTTP nie zostaje wysłane
- **AND** pod odpowiednimi polami widoczne są czytelne komunikaty walidacyjne po polsku (`role="alert"`, `aria-invalid`, `aria-describedby`)

#### Scenariusz: Edycja alertu i przełączenie trybu wyszukiwania
- **GIVEN** na liście istnieje alert `OLX` utworzony w trybie frazy (`query: "rower"`, `minPrice: 500`, `maxPrice: 1200`)
- **WHEN** użytkownik klika „Edytuj”, przełącza tryb na „Gotowy link”, wpisuje `https://www.olx.pl/oferty/q-rower/` i zapisuje zmiany
- **THEN** aplikacja wysyła `PATCH /api/watchers/:id` z `searchUrl` oraz jawnym `query: null`, `minPrice: null`, `maxPrice: null`
- **AND** po `200 OK` zamyka formularz i aktualizuje wpis na liście

#### Scenariusz: Zachowanie danych formularza przy błędzie API
- **GIVEN** użytkownik wypełnił formularz i serwer zwraca `400 Bad Request` lub `500 Internal Server Error`
- **WHEN** `apiClient` przekazuje błąd
- **THEN** formularz pozostaje otwarty z wprowadzonymi wartościami
- **AND** wyświetla czytelny komunikat błędu po polsku w `role="alert"` i ponownie odblokowuje przycisk zapisu

---

### REQ-WEB-15: Przełącznik aktywności (`isActive`) i usuwanie alertu z potwierdzeniem
Każdy element listy alertów udostępnia:
1. **Przełącznik aktywności (`isActive`):**
   - kliknięcie wysyła `PATCH /api/watchers/:id` z `{ isActive: !watcher.isActive }`,
   - w trakcie zapisu kontrolka jest tymczasowo zablokowana (zapobiega równoległym sprzecznym żądaniom),
   - w przypadku błędu API stan pozostaje zgodny z danymi serwera i wyświetlany jest komunikat błędu (`role="alert"`).
2. **Usuwanie alertu:**
   - kliknięcie „Usuń” otwiera dostępny dialog potwierdzenia (`role="dialog"`, `aria-modal="true"`) z nazwą usuwanego alertu oraz przyciskami „Anuluj” i „Usuń alert”,
   - potwierdzenie wysyła `DELETE /api/watchers/:id`; po `204 No Content` dialog się zamyka, a alert znika z listy (odświeżenie cache),
   - kliknięcie „Anuluj” lub naciśnięcie `Escape` zamyka dialog bez wysyłania żądania.

#### Scenariusz: Szybkie wstrzymanie i wznowienie alertu
- **GIVEN** na liście widoczny jest aktywny alert (`isActive: true`)
- **WHEN** użytkownik klika przełącznik aktywności przy tym alercie
- **THEN** aplikacja wysyła `PATCH /api/watchers/:id` z `{ isActive: false }`
- **AND** po `200 OK` status alertu zmienia się na „Wstrzymany” (zarówno tekstem, jak i stylem wizualnym)

#### Scenariusz: Potwierdzone usunięcie alertu
- **GIVEN** na liście widoczny jest alert „iPhone 13”
- **WHEN** użytkownik klika „Usuń”, a następnie w dialogu potwierdzenia klika „Usuń alert”
- **THEN** aplikacja wysyła `DELETE /api/watchers/:id`
- **AND** po `204 No Content` dialog się zamyka i alert „iPhone 13” nie jest już widoczny na liście

#### Scenariusz: Anulowanie usunięcia alertu
- **GIVEN** użytkownik otworzył dialog potwierdzenia usunięcia alertu „iPhone 13”
- **WHEN** klika „Anuluj” lub naciska klawisz `Escape`
- **THEN** dialog się zamyka, żadne żądanie `DELETE` nie jest wysyłane, a alert pozostaje na liście

---

### REQ-WEB-16: Dostępność (a11y), język polski i RWD modułu Watchers
Moduł Watchers spełnia standardy dostępności i responsywności zgodne z `REQ-WEB-11`:
- wszystkie teksty, etykiety, podpowiedzi, stany i komunikaty błędów pochodzą z `src/i18n/locales/pl.json`,
- status alertu („Aktywny” / „Wstrzymany”) oraz platforma (`OLX` / `Vinted`) są oznaczone tekstem, nie samym kolorem,
- formularz i dialog potwierdzenia są w pełni obsługiwane klawiaturą (`Tab`, `Enter`, `Escape`) z widocznym fokusem (`focus-visible`) i poprawnymi atrybutami ARIA (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `<label htmlFor>`, `role="alert"`, `aria-invalid`, `aria-describedby`),
- na szerokości `375px` oraz `1280px+` nie występuje poziome przewijanie strony (`overflow-x`), a długie `searchUrl` i `aiRequirements` poprawnie się zawijają/obcinają bez rozpychania układu.

#### Scenariusz: Responsywność listy i formularza na urządzeniu mobilnym
- **GIVEN** użytkownik otwiera Dashboard `/` na viewport `375x812`
- **WHEN** przegląda listę alertów z długim `searchUrl` oraz otwiera formularz „Dodaj alert” i dialog usuwania
- **THEN** na stronie nie pojawia się poziomy scrollbar, a wszystkie przyciski i pola formularza są czytelne i dostępne

---

### REQ-WEB-17: Testy jednostkowe/komponentowe i Playwright E2E dla modułu Watchers
- **Vitest + RTL (`apps/web/`):** pokrywa listę alertów (ładowanie, stan pusty, błąd + retry, filtry), formularz tworzenia/edycji (oba tryby wyszukiwania, walidację klienta, jawne `null` przy zmianie trybu, zachowanie danych przy błędzie API), przełącznik `isActive` (sukces i błąd) oraz usuwanie z dialogiem potwierdzenia (anulowanie i potwierdzenie).
- **Playwright E2E (`e2e/`):** weryfikuje w Chromium pełny przepływ zalogowanego użytkownika: utworzenie alertu `OLX` (tryb frazy) i `VINTED` (tryb `searchUrl` z ustawieniami AI), filtrowanie, przełączenie `isActive`, edycję, odświeżenie strony (trwałość danych z PostgreSQL), anulowanie i potwierdzenie usunięcia oraz izolację danych między dwoma kontami.

#### Scenariusz: Przepływ E2E pełnego CRUD Watchers w Chromium
- **GIVEN** uruchomione są `@alert-cenowy/api` (z PostgreSQL) oraz `@alert-cenowy/web`
- **WHEN** Playwright rejestruje Użytkownika A, tworzy alert `OLX` i `VINTED`, filtruje listę, wstrzymuje alert, edytuje go, odświeża stronę, usuwa alert po potwierdzeniu, a następnie loguje się jako Użytkownik B
- **THEN** wszystkie asercje przechodzą pomyślnie, a Użytkownik B nie widzi alertów Użytkownika A

---

## REMOVED

Brak (dawny placeholder `WatchersPlaceholder.tsx` zostaje zastąpiony przez zmodyfikowane `REQ-WEB-10`).
