import { useRef } from 'react';
import { REVEAL_EASE, useScrollReveal } from '../../hooks/useScrollReveal.js';
import {
  BirthCertificateCard,
  CERTIFICATE_ROW,
  CounterexamplesCard,
  ReportRow,
  TOMBSTONE_ROW,
  TombstoneCard,
} from '../report/ReportParts.jsx';
import { SECTION_GAP } from './spacing.js';

// Hard-coded sample: no fetch (the Landing page is static). The cards themselves are shared with a
// summon's real report (components/report), so the sample and a real report look the same.

// What the sample project's report says. The Equivalence Score is the share of tested units that
// are `equivalent` or `repaired` (non-pure units are skipped and not counted); the card works it
// out from these counts.
const UNITS = { equivalent: 16, repaired: 1, diverged: 1 };

// Deprecated APIs found by the autopsy, each with file and line.
const ROT = [
  ['print statement', 'wordcount.py:12'],
  ['dict.iteritems()', 'wordcount.py:31'],
  ['Integer / division', 'stats.py:27'],
];

// Every counterexample the property tests found, including the repaired one.
const COUNTEREXAMPLES = [
  {
    status: 'repaired',
    title: 'Integer division',
    input: 'total=7, lines=2',
    legacy: '3',
    modern: '3.5',
    note: 'Fixed with //.',
  },
  {
    status: 'diverged',
    title: 'Mixed-type sort',
    input: '["b", 2]',
    legacy: "[2, 'b']",
    modern: 'TypeError',
    note: 'Python 2 sorted numbers before text. Python 3 refuses.',
  },
];

const NAME = 'legacy-wordcount';
const ID = 'sample';

// "A sample Tombstone": the report every resurrection ends in, in two rows. First what died (the
// Tombstone card, with its illustration), then what came back (the Birth Certificate card). The
// intro slides in from the left and each row rises into place as it scrolls into view, the same as
// the sections above it.
export default function SampleTombstone() {
  const introRef = useRef(null);
  const tombstoneRowRef = useRef(null);
  const certificateRowRef = useRef(null);
  useScrollReveal(introRef, 'x');
  useScrollReveal(tombstoneRowRef, 'y');
  useScrollReveal(certificateRowRef, 'y');
  return (
    <section aria-labelledby="sample-title" className={SECTION_GAP}>
      <div ref={introRef} className="relative max-w-2xl">
        <h2 id="sample-title" className={`text-4xl text-bone ${REVEAL_EASE}`}>
          Every resurrection ends in a public report
        </h2>
        <p className={`mt-4 text-bone/80 ${REVEAL_EASE}`}>
          Every resurrection ends in a public report. The Tombstone records what died and why. The
          Birth Certificate records what came back, with the test results to prove it.
        </p>
      </div>

      <div className="mt-12 space-y-16 lg:space-y-20">
        <ReportRow rowRef={tombstoneRowRef} titleId="sample-tombstone-title" {...TOMBSTONE_ROW}>
          <TombstoneCard
            idPrefix={ID}
            name={NAME}
            rip="R.I.P. [ 2011 - 2020 ]"
            chips={['Python 2', 'Death era: Python 2 end of life, 2020']}
            cause={[
              'Python 2 reached end of life. Print statements and integer division rotted from within, and nothing outside could be trusted to run it any more.',
            ]}
            rot={ROT}
          />
        </ReportRow>
        <ReportRow
          rowRef={certificateRowRef}
          titleId="sample-certificate-title"
          {...CERTIFICATE_ROW}
          extra={<CounterexamplesCard idPrefix={ID} items={COUNTEREXAMPLES} found={2} repaired={1} />}
        >
          <BirthCertificateCard
            idPrefix={ID}
            name={NAME}
            modern="Python 3"
            reborn="Python 3.12"
            units={UNITS}
            files={4}
          />
        </ReportRow>
      </div>
    </section>
  );
}
