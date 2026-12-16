# Steam hours

**Configuración → Datos y biblioteca → Horas de Steam** compares recorded hours with the totals of one Steam account. Nothing is saved until the review is confirmed. Only the administrator sees the panel, because the server holds a single account.

## Server setup

Store these values only in the server deployment environment, then redeploy:

- `STEAM_API_KEY`: the key from <https://steamcommunity.com/dev/apikey>. Never use a `NEXT_PUBLIC_` name for it.
- `STEAM_PROFILE_ID`: the 17-digit number in `https://steamcommunity.com/profiles/<number>`.

Steam returns the list only when the key can see the account's game details, so set **Game details** to public in the profile's privacy settings.

## Rules

- A playthrough is compared when its game has a Steam page, its status is not Lista de deseos or Próximo, and its device is a PC or a Steam Deck.
- Games without hours start ticked. Games with different hours start unticked.
- A difference under half an hour counts as a match, so hours rounded by hand are not reported.
- Steam reports one total per game. When a game has several playthroughs, they are listed apart and start unticked.
- When a game links several Steam pages, the one with the most time is used.
- Each game is saved through the normal record API with its revision. A game that changed while the list was open is skipped and reported.
