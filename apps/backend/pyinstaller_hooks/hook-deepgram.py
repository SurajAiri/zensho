# PyInstaller hook for deepgram-sdk
# deepgram_sdk also uses dynamic imports for its submodules.
from PyInstaller.utils.hooks import collect_all

datas, binaries, hiddenimports = collect_all('deepgram_sdk')
