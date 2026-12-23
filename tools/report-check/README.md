# The check of a map's result

The Report page of the map can carry 16 digits which only the map's server graph and Guild Board's server can make. `check.mjs` is the reference of how, `example.json` an example with every step written out (its key is a made-up one), and `make-key.mjs` makes the real key into `~/.guildboard`, outside the repository, with the SQL that puts it into the online project's database (`cloud/README.md`). A character's `id` in a page is the game's id less 10000000 (46 for 10000046), which fits the word's 11 bits.

`node --test tools/report-check/check.test.mjs` checks the reference against the published answer of its cipher, and `make-key.test.mjs` beside it makes a key in a temporary home folder.
