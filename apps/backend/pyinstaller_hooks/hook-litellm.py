# PyInstaller hook for litellm
# litellm uses dynamic imports and ships critical JSON data files.
# Without this hook PyInstaller only collects metadata (.dist-info),
# causing a FileNotFoundError on startup when it tries to read
# model_prices_and_context_window_backup.json via pathlib.Path(__file__).
from PyInstaller.utils.hooks import collect_all

datas, binaries, hiddenimports = collect_all('litellm')
