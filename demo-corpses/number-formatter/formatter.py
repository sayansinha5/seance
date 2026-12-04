#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""formatter - Python 2 date/number formatting helpers (abandoned 2011)."""
import sys

DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]


def round_half_up(x):
    """Round to the nearest whole number."""
    # TRAP: Py2 round() rounds halves away from zero and returns a float:
    #   round(2.5) == 3.0, round(-0.5) == -1.0
    # Py3 rounds halves to even and returns an int: round(2.5) == 2.
    return round(x)


def percent(part, total):
    """Whole-number percentage of part in total."""
    if total == 0:
        return 0
    # TRAP: integer division. Py2: 100 * 1 / 3 == 33 for ints; Py3 true division.
    return 100 * part / total


def format_duration(seconds):
    """Format a number of seconds as H:MM:SS."""
    hours = seconds / 3600
    minutes = (seconds % 3600) / 60
    secs = seconds % 60
    return "%d:%02d:%02d" % (hours, minutes, secs)


def is_leap_year(year):
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)


def days_in_month(year, month):
    if month < 1 or month > 12:
        raise ValueError("month out of range")
    if month == 2 and is_leap_year(year):
        return 29
    return DAYS_IN_MONTH[month - 1]


def ordinal(n):
    """1 -> '1st', 2 -> '2nd', 11 -> '11th'."""
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return str(n) + suffix


def main(argv):
    print "7 seconds ->", format_duration(7)
    print "2.5 rounds to", round_half_up(2.5)
    print "1 of 3 is", percent(1, 3), "percent"
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
