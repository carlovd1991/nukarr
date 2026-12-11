"""Cron expressions for the automatic check: five fields, lists, ranges, steps, names and shortcuts.

The same rules as the live translation in the web app (app.js, `Cron`), so both accept and refuse
the same expressions with the same messages.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta

FIELDS = [
    ("minute", 0, 59, None),
    ("hour", 0, 23, None),
    ("day of month", 1, 31, None),
    ("month", 1, 12, ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]),
    ("day of week", 0, 7, ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]),
]
MACROS = {"@hourly": "0 * * * *", "@daily": "0 0 * * *", "@midnight": "0 0 * * *",
          "@weekly": "0 0 * * 0", "@monthly": "0 0 1 * *", "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *"}
ITEM = re.compile(r"^(\*|[a-z0-9]+(?:-[a-z0-9]+)?)(?:/(\d+))?$")
SEARCH_DAYS = 366 * 5  # far enough for 29 February


class Cron:
    def __init__(self, minutes, hours, days, months, weekdays, dom_all, dow_all):
        self.minutes, self.hours, self.days, self.months, self.weekdays = minutes, hours, days, months, weekdays
        self.dom_all, self.dow_all = dom_all, dow_all

    def day_matches(self, d: datetime) -> bool:
        if d.month not in self.months:
            return False
        a = d.day in self.days
        b = (d.isoweekday() % 7) in self.weekdays  # Sunday = 0
        if self.dom_all or self.dow_all:
            return a and b
        return a or b  # both restricted: either one, like classic cron

    def last(self, now: datetime) -> datetime | None:
        """The most recent matching minute at or before now."""
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        for i in range(SEARCH_DAYS):
            d = day - timedelta(days=i)
            if not self.day_matches(d):
                continue
            for h in reversed(self.hours):
                for m in reversed(self.minutes):
                    slot = d.replace(hour=h, minute=m)
                    if slot <= now:
                        return slot
        return None

    def next(self, now: datetime) -> datetime | None:
        """The first matching minute after now."""
        day = now.replace(hour=0, minute=0, second=0, microsecond=0)
        for i in range(SEARCH_DAYS):
            d = day + timedelta(days=i)
            if not self.day_matches(d):
                continue
            for h in self.hours:
                for m in self.minutes:
                    slot = d.replace(hour=h, minute=m)
                    if slot > now:
                        return slot
        return None


def parse(expr: str) -> Cron:
    """A Cron, or ValueError with a message for the user."""
    text = str(expr or "").strip().lower()
    if not text:
        raise ValueError("Type five fields: minute, hour, day of month, month and day of week.")
    if text.startswith("@"):
        if text not in MACROS:
            raise ValueError(f"{text} is not a known shortcut. Try @hourly, @daily, @weekly, @monthly or @yearly.")
        text = MACROS[text]
    parts = text.split()
    if len(parts) != 5:
        raise ValueError(f"Expected 5 fields, got {len(parts)}: minute, hour, day of month, month and day of week.")
    sets = []
    for i, (part, (name, lo_, hi_, names)) in enumerate(zip(parts, FIELDS)):
        label = name[0].upper() + name[1:]
        values: set[int] = set()
        for item in part.split(","):
            m = ITEM.match(item)
            if not m:
                raise ValueError(f'{label}: "{item}" is not valid.')

            def val(s: str) -> int:
                if s.isdigit():
                    return int(s)
                if names and s in names:
                    return names.index(s) + (1 if i == 3 else 0)
                raise ValueError(f'{label}: "{s}" is not a number{" or name" if names else ""}.')

            if m.group(1) == "*":
                lo, hi = lo_, hi_
            else:
                a, _, b = m.group(1).partition("-")
                lo = val(a)
                hi = val(b) if b else (hi_ if m.group(2) else lo)
                for v in (lo, hi):
                    if not lo_ <= v <= hi_:
                        raise ValueError(f"{label}: {v} is outside {lo_}–{hi_}.")
                if lo > hi:
                    raise ValueError(f"{label}: the range {a}-{b} runs backwards.")
            step = int(m.group(2)) if m.group(2) else 1
            if step < 1:
                raise ValueError(f"{label}: a step must be 1 or more.")
            values.update(0 if (i == 4 and v == 7) else v for v in range(lo, hi + 1, step))
        sets.append(sorted(values))
    return Cron(*sets, dom_all=parts[2] == "*", dow_all=parts[4] == "*")


def error(expr: str) -> str | None:
    try:
        parse(expr)
        return None
    except ValueError as e:
        return str(e)
