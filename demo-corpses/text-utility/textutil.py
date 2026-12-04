#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""textutil - tiny Python 2 text helpers (abandoned 2012)."""
import sys


def average_word_length(text):
    """Average word length, truncated to a whole number of characters."""
    words = text.split()
    if len(words) == 0:
        return 0
    total = 0
    for w in words:
        total += len(w)
    # TRAP: integer division. Py2: 7 / 2 == 3 ; Py3: 7 / 2 == 3.5
    return total / len(words)


def shout(text):
    """Upper-case text, coercing through unicode() like the old code did."""
    # TRAP: unicode() builtin is gone in Py3 (NameError).
    return unicode(text).upper()


def is_text(value):
    """True for any string type."""
    # TRAP: basestring is gone in Py3 (NameError).
    return isinstance(value, basestring)


def truncate(text, limit):
    """Cut text to `limit` characters, adding '...' when shortened."""
    if len(text) <= limit:
        return text
    return text[:limit] + "..."


def word_counts(text):
    """Map lower-cased word -> number of occurrences."""
    counts = {}
    for w in text.lower().split():
        if counts.has_key(w):
            counts[w] += 1
        else:
            counts[w] = 1
    return counts


def main(argv):
    if len(argv) < 2:
        print "usage: textutil.py TEXT"
        return 1
    print shout(argv[1])
    print "avg word length:", average_word_length(argv[1])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
