# Werk Planner Ruben

Een kanban planner voor persoonlijk werkbeheer, opnieuw opgebouwd rond Python en SQLite.

## Wat zit erin

- Taken aanmaken, bewerken en verwijderen
- Vier kolommen: `Te doen`, `Bezig`, `Controle` en `Klaar`
- Drag-and-drop tussen kolommen
- Zoekveld en prioriteitsfilter
- Opslag in een fysieke SQLite database op schijf
- Historie van taakwijzigingen in een aparte `task_history` tabel
- Archief met afgeronde taken en mogelijkheid om taken opnieuw te openen

## Starten

Deze versie gebruikt alleen de Python standaardbibliotheek.

1. Installeer Python 3.13 of nieuwer.
2. Start de server:

```bash
python server.py
```

3. Open daarna `http://127.0.0.1:8000` in je browser.

Volgens Python.org is Python 3.13 momenteel de nieuwste grote stabiele release.
Bron: https://www.python.org/

## Opslag en historie

- De database staat in `data/werk_planner_ruben.sqlite3`
- `tasks` bewaart de actuele taken
- `task_history` bewaart snapshots van elke wijziging
- Afgeronde taken blijven beschikbaar in het archief

## Structuur

- `server.py` bevat de Python webserver, API en SQLite-logica
- `index.html` bevat de pagina-opbouw
- `styles.css` bevat de styling
- `app.js` bevat de browserinteractie met de Python API

## Mogelijke vervolgstappen

- Inloggen per gebruiker
- Labels, deadlines en subtaken
- Rapportage over historische taken
