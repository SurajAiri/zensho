"""
AI Video Editor CLI
===================

Usage::

    ai-video-editor run      <directory> [-f davinci]  # process + export (recommended)
    ai-video-editor process  <directory>               # transcribe + rough-cut all videos
    ai-video-editor export   <dir> -f davinci          # export only
    ai-video-editor status   <directory>               # show project status
    ai-video-editor config   set|clear|show            # manage API keys
    ai-video-editor version                            # print version and exit
"""

import argparse
import asyncio
import getpass
import os
import sys

from loguru import logger

from app.config.env import clear_all_api_keys
from app.utils.constants import APP_VERSION, ENV_FILE_PATH


def _configure_logging(verbose: bool = False):
    logger.remove()
    level = "DEBUG" if verbose else "INFO"
    logger.add(
        sys.stderr,
        level=level,
        format="<level>{level: <8}</level> | {message}",
        colorize=True,
    )


# --------------------------------------------------------------------------- #
# Onboarding — prompt for missing API keys                                     #
# --------------------------------------------------------------------------- #


def _onboard_missing_keys() -> None:
    """If required API keys are missing, interactively prompt the user.

    Only prompts for keys that are not already set — keys that are
    already configured are silently skipped.
    Uses AppConfigManager to determine which keys are required based
    on enabled providers.
    """
    from app.config.env import set_api_key
    from app.config.config import AppConfigManager

    manager = AppConfigManager()
    missing = manager.get_missing_api_keys()
    if not missing:
        return

    # Build a clear message showing what's missing (and what's already set)
    configured = manager.get_configured_keys()
    already_set = [k for k, v in configured.items() if v]

    if len(missing) == 1:
        print(f"\n⚠  Missing API key: {missing[0]}")
    else:
        print("\n⚠  Missing API keys:")
        for key in missing:
            print(f"   • {key}")

    if already_set:
        print(f"   (already configured: {', '.join(already_set)})")

    print(
        "\nYou can set them now, or later with:\n"
        "   ai-video-editor config set <KEY_NAME>\n"
    )

    for key in missing:
        value = getpass.getpass(f"  Enter {key} (hidden): ").strip()
        if not value:
            logger.error(f"No value provided for {key}. Aborting.")
            sys.exit(1)
        set_api_key(key, value)

    print()
    logger.info(f"API keys saved to {ENV_FILE_PATH}\n")


# --------------------------------------------------------------------------- #
# Config sub-command handlers                                                  #
# --------------------------------------------------------------------------- #


def _handle_config(args) -> None:
    """Dispatch config sub-commands (set / clear / show)."""
    from app.config.env import (
        clear_api_key,
        load_env,
        set_api_key,
    )
    from app.config.config import AppConfigManager

    load_env()

    if args.config_action == "show":
        manager = AppConfigManager()
        status = manager.get_configured_keys()
        print("\nAPI Key Status:\n")
        for key, is_set in status.items():
            icon = "✓ set" if is_set else "✗ not set"
            print(f"  {key}: {icon}")

        # Show available providers
        if manager.config:
            print("\nLLM Providers:")
            for p in manager.config.llm_providers:
                status_icon = "✓" if p.enabled else "✗"
                key_icon = "🔑" if p.has_api_key else "  "
                print(f"  [{status_icon}] {p.name} ({p.slug}) {key_icon}")
                if p.models:
                    for m in p.models[:3]:
                        print(f"      • {m}")
                    if len(p.models) > 3:
                        print(f"      ... and {len(p.models) - 3} more")
            print(f"\n  Default model: {manager.config.default_model}")
        print()

    elif args.config_action == "set":
        if not args.key_name:
            logger.error(
                "Note: Don't mention API key in command. Usage: ai-video-editor config set <KEY_NAME>"
            )
            sys.exit(1)
        value = getpass.getpass(f"Enter value for {args.key_name} (hidden): ").strip()
        if not value:
            logger.error("No value provided. Aborting.")
            sys.exit(1)
        set_api_key(args.key_name, value)
        logger.info(f"{args.key_name} saved.")

    elif args.config_action == "clear":
        if args.key_name and args.key_name.lower() == "all":
            clear_all_api_keys()
            logger.info("All API keys cleared.")
            return
        if not args.key_name:
            logger.error(
                "Usage: ai-video-editor config clear <KEY_NAME> or ai-video-editor config clear all"
            )
            sys.exit(1)
        clear_api_key(args.key_name)
        logger.info(f"{args.key_name} cleared.")


# --------------------------------------------------------------------------- #
# CLI entry-point                                                              #
# --------------------------------------------------------------------------- #


def main():
    parser = argparse.ArgumentParser(
        prog="ai-video-editor",
        description=(
            "AI Video Editor CLI — process and export video projects from a directory"
        ),
        epilog=(
            "Tip: run 'ai-video-editor config show' to see configured API keys "
            "and providers, or 'ai-video-editor config set <KEY>' to add a key."
        ),
    )
    parser.add_argument(
        "-v", "--verbose", action="store_true", help="Enable debug logging"
    )

    subparsers = parser.add_subparsers(dest="command", required=True)

    # -- run (recommended) ---------------------------------------------------
    run = subparsers.add_parser(
        "run",
        help="Process all videos and export in one step (recommended)",
        epilog="Requires API keys for your enabled LLM provider and DEEPGRAM_API_KEY. Use 'config set' to add them.",
    )
    run.add_argument("directory", help="Directory containing video files")
    run.add_argument(
        "-f",
        "--format",
        choices=["preview", "final", "davinci"],
        default="davinci",
        help="Export format (default: davinci)",
    )
    run.add_argument(
        "--force",
        action="store_true",
        help="Re-process and re-export everything from scratch",
    )
    run.add_argument(
        "--model",
        default=None,
        help="Override the default LLM model for this run (e.g. 'groq/llama-3.3-70b-versatile')",
    )

    # -- process -------------------------------------------------------------
    proc = subparsers.add_parser(
        "process",
        help="Process all videos in a directory (extract audio, transcribe, rough cut)",
        epilog="Requires API keys for your enabled LLM provider and DEEPGRAM_API_KEY. Use 'config set' to add them.",
    )
    proc.add_argument("directory", help="Directory containing video files")
    proc.add_argument(
        "--force",
        action="store_true",
        help="Re-process all videos even if already completed",
    )
    proc.add_argument(
        "--model",
        default=None,
        help="Override the default LLM model for this run (e.g. 'gemini/gemini-2.5-flash')",
    )

    # -- export --------------------------------------------------------------
    exp = subparsers.add_parser(
        "export",
        help="Export the processed project",
    )
    exp.add_argument("directory", help="Directory containing the project")
    exp.add_argument(
        "-f",
        "--format",
        choices=["preview", "final", "davinci"],
        default="davinci",
        help="Export format (default: davinci)",
    )
    exp.add_argument(
        "--force",
        action="store_true",
        help="Re-export even if output already exists",
    )

    # -- status --------------------------------------------------------------
    stat = subparsers.add_parser("status", help="Show project status")
    stat.add_argument("directory", help="Directory containing the project")

    # -- config --------------------------------------------------------------
    cfg = subparsers.add_parser(
        "config",
        help="Manage API keys (set, clear, show) [Don't mention API Key in Command]",
    )
    cfg.add_argument(
        "config_action",
        choices=["set", "clear", "show"],
        help="Action: set a key, clear a key, or show status",
    )
    cfg.add_argument(
        "key_name",
        nargs="?",
        default=None,
        help="API key name (e.g. DEEPGRAM_API_KEY).[DON'T MENTION API KEY IN COMMAND] Required for set/clear. [Use 'clear all' to clear all keys]",
    )

    # -- version -------------------------------------------------------------
    subparsers.add_parser("version", help="Print version and exit")

    args = parser.parse_args()
    _configure_logging(args.verbose)

    # ---- Version command (no env needed) -----------------------------------
    if args.command == "version":
        print(f"ai-video-editor {APP_VERSION}")
        return

    # ---- Config command (no lock, no env needed) ---------------------------
    if args.command == "config":
        _handle_config(args)
        return

    # ---- Load .env early ---------------------------------------------------
    from app.config.env import load_env

    load_env()

    # ---- Status is read-only — no lock, no key check -----------------------
    if args.command == "status":
        from app.cli.runner import show_status

        show_status(args.directory)
        return

    # ---- Pipeline commands need API keys -----------------------------------
    _onboard_missing_keys()

    # ---- Process, export, and run acquire an exclusive lock ----------------
    from app.cli.lock import ProjectLock

    directory = os.path.abspath(args.directory)
    if not os.path.isdir(directory):
        logger.error(f"Not a directory: {directory}")
        sys.exit(1)

    lock = ProjectLock(directory)
    try:
        lock.acquire()
    except RuntimeError as e:
        logger.error(str(e))
        sys.exit(1)

    try:
        if args.command == "run":
            from app.cli.runner import run_project

            asyncio.run(
                run_project(
                    directory,
                    export_format=args.format,
                    force=args.force,
                    model=args.model,
                )
            )

        elif args.command == "process":
            from app.cli.runner import process_directory

            asyncio.run(
                process_directory(directory, force=args.force, model=args.model)
            )

        elif args.command == "export":
            from app.cli.runner import export_project

            asyncio.run(
                export_project(directory, export_format=args.format, force=args.force)
            )
    finally:
        lock.release()
