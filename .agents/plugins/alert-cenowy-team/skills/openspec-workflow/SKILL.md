---
name: openspec-workflow
description: >-
  Standard i szablony OpenSpec (Spec-Driven Development) dla repozytorium Alert Cenowy:
  struktura openspec/, format proposal.md, delta spec.md (ADDED/MODIFIED/REMOVED + GIVEN/WHEN/THEN),
  design.md, tasks.md, review.md, qa-report.md oraz archiwizacja zmian.
---

# OpenSpec Workflow

Projekt wykorzystuje lekką, czystą strukturę **OpenSpec** w katalogu `openspec/` (bez zewnętrznego CLI).

## Struktura katalogów

```text
openspec/
├── config.yaml
├── specs/                        # Źródło prawdy — aktualne zachowanie systemu
│   └── <domena>/spec.md
└── changes/                      # Aktywne zmiany
    ├── <change-name>/
    │   ├── proposal.md           # Po co i jaki zakres (BA)
    │   ├── specs/<domena>/spec.md# Delta wymagań (BA)
    │   ├── design.md             # Architektura i kontrakty (Architekt)
    │   ├── tasks.md              # Lista zadań i poprawek (Senior Dev)
    │   ├── qa-report.md          # Raport QA (QA Engineer)
    │   ├── review.md             # Historia cykli review 1/3..3/3 (Senior Dev / Koordynator)
    │   └── test-evidence/        # Screenshoty z localhost (QA Engineer)
    └── archive/                  # Zakończone i zsynchronizowane zmiany
        └── YYYY-MM-DD-<change-name>/
```

## Szablon delta specyfikacji (`specs/<domena>/spec.md`)

```markdown
# <Domena> — Delta Spec

## ADDED

### REQ-<DOMENA>-01: <krótki tytuł>
Opis wymagania.

#### Scenariusz: <nazwa>
- **GIVEN** <warunek początkowy>
- **WHEN** <akcja>
- **THEN** <oczekiwany rezultat>

## MODIFIED
(zmienione istniejące wymagania)

## REMOVED
(usunięte wymagania z uzasadnieniem)
```

## Synchronizacja i archiwizacja (po zakończeniu zmiany i akceptacji użytkownika)

1. Przenieś zaakceptowane wymagania `ADDED` / `MODIFIED` i usuń `REMOVED` w odpowiednich plikach `openspec/specs/<domena>/spec.md`.
2. Przenieś cały katalog `openspec/changes/<change-name>/` do `openspec/changes/archive/YYYY-MM-DD-<change-name>/`.
3. Zweryfikuj, że `openspec/specs/` spójnie opisuje aktualne zachowanie kodu.
