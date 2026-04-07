# Werk Planner Ruben

Een lichte kanban board planner voor persoonlijk werkbeheer, geïnspireerd door tools zoals JIRA.

## Wat zit erin

- Taken aanmaken, bewerken en verwijderen
- Vier kolommen: `Te doen`, `Bezig`, `Controle` en `Klaar`
- Drag-and-drop tussen kolommen
- Zoekveld en prioriteitsfilter
- Lokale opslag via `localStorage`, zodat taken bewaard blijven in de browser
- Archief met afgeronde taken en mogelijkheid om taken opnieuw te openen

## Starten

Omdat dit project geen buildstap of externe packages gebruikt, kun je het direct openen:

1. Open `index.html` in een browser.

Of draai lokaal een simpele static server als je dat prettiger vindt.

## Publiceren naar GitHub

Als je lokaal `git` beschikbaar hebt, kun je het project publiceren met:

```bash
git init
git branch -M main
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/RubenVS010/Werk-planner-Ruben.git
git push -u origin main
```

## Structuur

- `index.html` bevat de pagina-opbouw
- `styles.css` bevat de styling
- `app.js` bevat alle logica voor takenbeheer en opslag

## Mogelijke vervolgstappen

- Synchronisatie met een backend of database
- Inloggen per gebruiker
- Labels, deadlines en subtaken
- Export van afgeronde taken
