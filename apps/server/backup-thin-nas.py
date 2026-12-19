#!/usr/bin/env python3
# Thins a copy of the Cloudflare backups kept off Cloudflare (docs/cloudflare.md, "A copy off Cloudflare"; Lars,
# 2026-12-19). A TrueNAS pulls the bucket in COPY mode, which never deletes, so this removes there what the bucket's own
# thinning (src/backup-retention.ts) removes, and keeps the newest night of each month for ever after a year, as Time
# Machine keeps its oldest until the disk is full. Each night is whole and each file is kept once by its hash, so any
# night can go: a file goes once no kept night names it. Within a year it keeps what the bucket keeps, so the COPY
# brings nothing back. Python, as a TrueNAS has it and has no Node.
#
#   python3 backup-thin-nas.py /mnt/Data/gp-backups [--dry-run] [--today YYYY-MM-DD]
import argparse
import datetime
import json
import os
import re
import sys

# How far back each kind reaches, in days: as BACKUP_RETENTION in src/backup-retention.ts, with no end to the months.
DAILY = 14
WEEKLY = 56

DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EPOCH = datetime.date(1970, 1, 1)


def day_number(day):
    """Days since 1970-01-01, or None for a name that is not a day."""
    if not DAY.match(day):
        return None
    try:
        return (datetime.date.fromisoformat(day) - EPOCH).days
    except ValueError:
        return None


def kept_nights(days, today):
    """The days to keep on `today`: every one of the last two weeks; older, the newest of each week up to eight weeks
    back; older still, the newest of each month. A name that is not a day, or a day after today, is kept."""
    now = day_number(today)
    keep, weeks, months = set(), set(), set()
    for day in sorted(days, reverse=True):
        n = day_number(day)
        if n is None or now - n < DAILY:
            keep.add(day)
        elif now - n < WEEKLY:
            # The Monday of the day's week, as keptBackups' weekOf.
            week = n - ((n + 3) % 7)
            if week not in weeks:
                keep.add(day)
            weeks.add(week)
        else:
            if day[:7] not in months:
                keep.add(day)
            months.add(day[:7])
    return keep


def names(folder, suffix=""):
    """The names in a folder that end in `suffix`, without it; none if the folder is not there."""
    if not os.path.isdir(folder):
        return []
    return [f[: len(f) - len(suffix)] for f in os.listdir(folder) if f.endswith(suffix)]


def thin_org(org, today, dry_run):
    """Thins one organisation's folder. Returns what went, or None when it left everything as it was."""
    nights_dir = os.path.join(org, "nights")
    days = names(nights_dir, ".json")
    if not days:
        return []
    keep = kept_nights(days, today)
    if not keep:
        # Never every night: an empty rule's answer is a fault, not a wish.
        return None
    blobs, bibles = set(), set()
    for day in keep:
        try:
            with open(os.path.join(nights_dir, day + ".json"), encoding="utf-8") as f:
                night = json.load(f)
        except (OSError, ValueError) as e:
            # A night that cannot be read leaves its files unknown: remove nothing.
            print(f"{org}: {day}.json not read ({e}), nothing removed", file=sys.stderr)
            return None
        blobs.update(night.get("blobs", []))
        bibles.update(night.get("bibles", []))
    gone = [os.path.join(nights_dir, d + ".json") for d in days if d not in keep]
    gone += [os.path.join(org, "files", h) for h in names(os.path.join(org, "files")) if h not in blobs]
    gone += [os.path.join(org, "bibles", h + ".json") for h in names(os.path.join(org, "bibles"), ".json") if h not in bibles]
    if not dry_run:
        for path in gone:
            os.remove(path)
    return gone


def main():
    p = argparse.ArgumentParser(description="Thin a copy of Gospel Presenter's Cloudflare backups.")
    p.add_argument("root", help="the folder the bucket is copied to, with orgs/ in it")
    p.add_argument("--dry-run", action="store_true", help="say what would go, remove nothing")
    p.add_argument("--today", default=datetime.datetime.now(datetime.timezone.utc).date().isoformat(), help="the day to thin on, UTC")
    a = p.parse_args()
    orgs = os.path.join(a.root, "orgs")
    if not os.path.isdir(orgs):
        sys.exit(f"{orgs} is not there")
    failed = False
    for org in sorted(os.listdir(orgs)):
        gone = thin_org(os.path.join(orgs, org), a.today, a.dry_run)
        if gone is None:
            failed = True
            continue
        nights = sum(1 for g in gone if os.sep + "nights" + os.sep in g)
        print(f"{org}: {'would remove' if a.dry_run else 'removed'} {nights} nights, {len(gone) - nights} files")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
