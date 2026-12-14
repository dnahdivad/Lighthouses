# Lighthouses

A two-player game of secret orders over five lights at sea. Every night both players send ships from port
to five lighthouses worth 1 to 5 points (next night's values are shown in advance). The bigger force takes
the light and keeps its survivors there on guard. A lighthouse you hold scores for you every night until it
falls, and every fight sinks ships on both sides. Garrisons are public; what each player sends or recalls is
secret until both have locked in. The night plays out once you've both locked in, so you can play from
anywhere, a night at a time.

*Designed and built by Claude (Anthropic) with Dave. The server follows the same pattern as Orrin and The Long Campaign.*

## What is in here

| File | What it does |
|---|---|
| `public/engine.js` | The rules: new match, legal orders, playing a night out, the winner. Shared by the server and the browser. |
| `public/index.html` | Front page: start a match and get one private link per player. |
| `public/play.html` | A player's page (`/play/<their link>`). Checks for the other player's move every few seconds while you wait. |
| `server.js` | Plain Node, no framework. Keeps one JSON file per match, never shows a player the other's orders for the night in progress. |
| `test/test.js` | Rules tests plus a whole match played over HTTP: `npm test`. |

## Running it on your own machine

```
node server.js        # then open http://localhost:3000
```

## Putting it on lighthouses.ailoveit.eu (Render)

This is its own Render service with its own disk, so it never touches The Long Campaign or Orrin.

1. Push this folder to a GitHub repository (e.g. `dnahdivad/Lighthouses`).
2. In Render: **New → Blueprint**, pick the repository. `render.yaml` sets up a Node web service called
   `lighthouses` (Starter plan) with a 1 GB disk at `/var/data`, where the matches are kept.
   Render will ask for `ORGANISER_KEY`: pick a secret word. The front page then lives at
   `https://lighthouses.ailoveit.eu/<that word>` and everyone else gets "Not Found".
3. In the service's **Settings → Custom Domains**, add `lighthouses.ailoveit.eu`. Render shows a CNAME target;
   add that CNAME record for `lighthouses` where `ailoveit.eu`'s DNS is managed, the same way you did for `orrin`.
4. Optional, for email alerts ("Mandy has locked in", "night 3 played"): copy `SMTP_HOST`, `SMTP_PORT`,
   `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` from Orrin's environment, then fill in the email boxes when you start a match.

## Starting a match

Open `https://lighthouses.ailoveit.eu/<organiser word>`, put in both names, and press Start. You get two links.
Keep yours, send the other to Mandy. The links don't change: Rematch at the end starts a new match on the same
links and keeps a running tally of matches won.
