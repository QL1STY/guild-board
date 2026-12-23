"""Guild Board on the phone (the phone app's design): a copy of what the pages show, sealed with a key that only this PC and
the player's phones hold."""
from __future__ import annotations

# The format of the copy a phone reads; a phone that does not know it asks to be updated.
FORMAT = 1
# Whether Settings shows Phone to every player. Nobody else can get the app yet, so a release says no; on the player's own
# PC `guildboard --show-phone` shows it.
SHOWN = False
# The row of the store's meta table that `--show-phone` writes.
SHOWN_META = "phone_shown"
