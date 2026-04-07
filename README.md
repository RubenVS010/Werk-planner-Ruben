# Werk Planner Ruben

Een lichte kanban board planner voor persoonlijk werkbeheer, geinspireerd door tools zoals JIRA.

## Wat zit erin

- Taken aanmaken, bewerken en verwijderen
- Vier kolommen: `Te doen`, `Bezig`, `Controle` en `Klaar`
- Drag-and-drop tussen kolommen
- Zoekveld en prioriteitsfilter
- Opslag in een SQLite database in de browser
- Historie van taakwijzigingen in een aparte `task_history` tabel
- Backup downloaden als `.sqlite` bestand en later weer importeren
- Archief met afgeronde taken en mogelijkheid om taken opnieuw te openen

## Starten

Omdat dit project geen buildstap of externe packages gebruikt, kun je het direct openen:

1. Open `index.html` in een browser.

Of draai lokaal een simpele static server als je dat prettiger vindt.

## Opslag en backup

De app gebruikt `sql.js` om een SQLite database in de browser te draaien. Na elke wijziging wordt de database opnieuw opgeslagen, zodat taken en historie behouden blijven.

- `tasks` bewaart de actuele taken
- `task_history` bewaart historische snapshots van wijzigingen
- `Backup downloaden` exporteert de complete database als `.sqlite`
- `Backup importeren` laadt een eerder opgeslagen database terug

## Structuur

- `index.html` bevat de pagina-opbouw
- `styles.css` bevat de styling
- `app.js` bevat alle logica voor takenbeheer, historie en SQLite-opslag

## Mogelijke vervolgstappen

- Synchronisatie met een server-side SQLite backend
- Inloggen per gebruiker
- Labels, deadlines en subtaken
- Rapportage over historische taken
