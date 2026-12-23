"""The Android shell in phone/ (the phone app's design, section 7). Source files alone are read, so these run on a PC
with no Android SDK and no installed packages."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
PHONE = ROOT / "phone"
ANDROID = PHONE / "android"
SOURCES = ANDROID / "app" / "src"
JAVA = SOURCES / "main" / "java" / "io" / "github" / "ql1sty" / "guildboard"
APP_ID = "io.github.ql1sty.guildboard"
NS = "{http://schemas.android.com/apk/res/android}"
PERMISSIONS = {f"android.permission.{name}" for name in ("INTERNET", "CAMERA", "VIBRATE")}
PINNED = {
    "@capacitor/android": "8.7.1",
    "@capacitor/core": "8.7.1",
    "@capacitor/cli": "8.7.1",
    "@capacitor/app": "8.1.3",
}


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _manifests() -> list[ET.Element]:
    found = sorted(SOURCES.rglob("AndroidManifest.xml"))
    assert found, "no source manifest"
    return [ET.fromstring(_read(path)) for path in found]


def _asked(manifest: ET.Element) -> set[str]:
    return {
        element.get(f"{NS}name")
        for element in manifest
        if element.tag.startswith("uses-permission") and element.get("{http://schemas.android.com/tools}node") != "remove"
    }


def test_the_permissions_are_the_three():
    assert set().union(*(_asked(manifest) for manifest in _manifests())) == PERMISSIONS


def test_the_installed_plugins_ask_for_no_other_permission():
    installed = PHONE / "node_modules" / "@capacitor"
    if not installed.is_dir():
        pytest.skip("phone/node_modules is not installed")
    for path in installed.glob("*/*/src/main/AndroidManifest.xml"):
        assert _asked(ET.fromstring(_read(path))) <= PERMISSIONS, path


def test_backup_and_cleartext_are_off():
    application = ET.fromstring(_read(SOURCES / "main" / "AndroidManifest.xml")).find("application")
    assert application.get(f"{NS}allowBackup") == "false"
    assert application.get(f"{NS}usesCleartextTraffic") == "false"
    assert application.get(f"{NS}debuggable") is None
    assert application.get(f"{NS}networkSecurityConfig") is None
    # Android 12 and later copies from phone to phone whatever allowBackup says, unless these rules leave it out.
    assert application.get(f"{NS}dataExtractionRules") == "@xml/data_extraction_rules"
    rules = ET.fromstring(_read(SOURCES / "main" / "res" / "xml" / "data_extraction_rules.xml"))
    domains = {"root", "file", "database", "sharedpref", "external"}
    for way in ("cloud-backup", "device-transfer"):
        assert {element.get("domain") for element in rules.find(way).findall("exclude")} == domains


def test_the_web_view_is_https_quiet_and_debugged_only_in_a_debug_build():
    config = _read(PHONE / "capacitor.config.ts")
    assert f'appId: "{APP_ID}"' in config
    assert 'appName: "Guild Board"' in config
    assert '"../web/dist-phone"' in config
    assert 'androidScheme: "https"' in config
    assert "cleartext: false" in config
    assert "allowMixedContent: false" in config
    assert "minWebViewVersion: 113" in config and 'errorPath: "old.html"' in config
    assert 'loggingBehavior: "none"' in config
    assert not re.search(r"^\s*webContentsDebuggingEnabled\s*:", config, re.MULTILINE)
    assert not re.search(r"^\s*(url|allowNavigation)\s*:", config, re.MULTILINE)
    assert f'applicationId "{APP_ID}"' in _read(ANDROID / "app" / "build.gradle")


def test_the_versions_are_exact():
    package = json.loads(_read(PHONE / "package.json"))
    listed = {**package["dependencies"], **package["devDependencies"]}
    assert {name: listed.get(name) for name in PINNED} == PINNED
    for name, version in listed.items():
        assert re.fullmatch(r"\d+\.\d+\.\d+", version), f"{name} {version} is a range"
    locked = json.loads(_read(PHONE / "package-lock.json"))["packages"]
    assert {name: locked[f"node_modules/{name}"]["version"] for name in PINNED} == PINNED
    wrapper = _read(ANDROID / "gradle" / "wrapper" / "gradle-wrapper.properties")
    assert re.search(r"^distributionSha256Sum=[0-9a-f]{64}$", wrapper, re.MULTILINE)


def test_no_google_service_analytics_or_crash_reporting_is_built_in():
    # Named one by one: a build leaves a folder called .gradle beside them.
    names = ("build.gradle", "settings.gradle", "variables.gradle", "capacitor.settings.gradle", "app/build.gradle",
             "app/capacitor.build.gradle")
    gradle = "".join(_read(ANDROID / name) for name in names)
    package = _read(PHONE / "package.json")
    for word in ("google-services", "com.google.gms", "firebase", "crashlytics", "analytics", "sentry"):
        assert word not in gradle.lower() and word not in package.lower(), word


def test_the_kept_value_is_sealed_by_a_keystore_key_and_never_logged():
    plugin = _read(JAVA / "KeepPlugin.kt")
    assert '@CapacitorPlugin(name = "Keep")' in plugin
    for name in ("get", "set", "clear"):
        assert re.search(rf"@PluginMethod\s+fun {name}\(call: PluginCall\)", plugin), name
    assert '"AndroidKeyStore"' in plugin
    assert '"AES/GCM/NoPadding"' in plugin
    assert "setKeySize(256)" in plugin
    assert "setRandomizedEncryptionRequired(false)" not in plugin
    assert "JSObject.NULL" in plugin or "JSONObject.NULL" in plugin
    for path in JAVA.iterdir():
        assert not re.search(r"\bLog\.|Logger\.|println|printStackTrace|System\.(out|err)", _read(path)), path.name
    activity = _read(JAVA / "MainActivity.java")
    for name in ("KeepPlugin", "GroundPlugin"):
        assert activity.index(f"registerPlugin({name}.class)") < activity.index("super.onCreate"), name


def test_the_page_lies_under_the_bars_before_android_15_too():
    """Android 15 lays every app out edge to edge. Before it the app has to ask, or the page ends at the bars with a seam. It asks once
    Capacitor has set the app's own theme: asked earlier, the window is made with the launch theme and keeps its title bar."""
    activity = _read(JAVA / "MainActivity.java")
    assert activity.index("super.onCreate(savedInstanceState);") < activity.index("EdgeToEdge.enable(this);")


def test_git_ignores_keys_local_paths_and_build_output():
    if shutil.which("git") is None or not (ROOT / ".git").exists():
        pytest.skip("no git checkout")
    ignored = [
        "android-release.jks", "phone/android/android-release.jks", "phone/x.keystore", "phone/android-release.pass",
        "phone/android/local.properties", "phone/node_modules/a/index.js", "phone/android/app/build/outputs/apk/a.apk",
        "phone/android/build/a", "phone/android/.gradle/a", "phone/android/app/src/main/assets/public/index.html",
    ]
    done = subprocess.run(["git", "-C", str(ROOT), "check-ignore", "--no-index", *ignored], capture_output=True, text=True)
    assert done.stdout.split() == ignored
    tracked = subprocess.run(["git", "-C", str(ROOT), "ls-files"], capture_output=True, text=True, check=True).stdout
    for name in tracked.splitlines():
        assert not re.search(r"\.(jks|keystore|p12|apk|aab)$|(^|/)(local\.properties|node_modules)(/|$)", name), name
        assert not name.endswith("android-release.pass"), name


def test_build_ps1_is_plain_ascii_and_leaves_the_session_as_it_was():
    script = _read(PHONE / "build.ps1")
    assert script.isascii()  # Windows PowerShell 5.1 reads a file with no BOM in the ANSI code page.
    assert "--max-workers=2" in script and "--no-daemon" in script and "BelowNormal" in script
    assert "SetEnvironmentVariable" not in script and "setx" not in script
    assert "finally" in script
