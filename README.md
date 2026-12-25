# Alert Cenowy — OLX & Vinted

## O projekcie

**Alert Cenowy** to self-hosted agregat ogłoszeń z platform **OLX** oraz **Vinted**, stworzony z myślą o hostowaniu na lokalnym / domowym serwerze.

Główny problem, który aplikacja rozwiązuje, to szum w wyszukiwarkach ogłoszeń — np. przy szukaniu *Mac mini M4 Pro 24 GB RAM* regularnie wpadają starsze modele (M2), wersje bez *Pro*, warianty z 16 GB RAM albo same akcesoria. Dlatego każda nowa oferta przejdzie przez **Gemini Decisions API (`gemini-decision-2`)**, które szybko oceni dopasowanie do wymagań użytkownika (logika Tak/Nie bez generowania zbędnego tekstu), a aplikacja będzie śledzić ceny i powiadamiać o trafionych okazjach oraz obniżkach.

## Cel edukacyjny

Projekt powstaje **świadomie i powoli — krok po kroku**. Zamiast generować całą aplikację naraz, każdy etap zaczyna się od krótkiej dyskusji nad architekturą i decyzjami technicznymi, tak aby w praktyce przećwiczyć komercyjny stack backendowy i full-stackowy.

## Planowany stack technologiczny

- **Backend:** NestJS (TypeScript) + PostgreSQL + Prisma ORM
- **Autentykacja:** JWT (rejestracja/logowanie, guardy, kontekst zalogowanego użytkownika)
- **AI:** Gemini Decisions API (`gemini-decision-2`) przez oficjalne SDK `@google/genai` (3 kubełki: *Pasuje* / *Do sprawdzenia* / *Odrzucone*, opcjonalna analiza zdjęć)
- **Frontend:** prosty interfejs w Tailwind CSS (docelowo również PWA)
- **Powiadomienia:** do wyboru na etapie 9 (PWA Web Push / e-mail / SMS, np. SNS / komunikator)
- **Uruchomienie docelowe:** Docker Compose na serwerze domowym

## Zasada pracy

Szczegółową kolejność etapów i postępy znajdziesz w [ROADMAP.md](./ROADMAP.md).

Każdy etap rozpoczynamy od rozmowy i uzgodnienia podejścia — kod dopisujemy dopiero po podjęciu decyzji projektowych dla danego kroku.
