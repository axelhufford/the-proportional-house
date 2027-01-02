import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScrollArea } from '../components/ScrollArea';
import { SainteLagueDemo } from '../components/SainteLagueDemo';
import { buildEmbedSnippet } from '../lib/embedSnippet';
import { useDocumentTitle } from '../lib/useDocumentTitle';
// The curated polling-error table is imported directly from the pipeline's
// committed baseline — single source of truth, so this page can never drift
// from what the band actually uses.
import POLLING_ERROR from '../../data-pipeline/baseline/polling_error.json';
import { ROUTE_META } from '../lib/routeMeta';
import { fmtMargin, fmtSigned } from '../lib/format';
import { fetchJson } from '../lib/fetchJson';
import {
  FINAL_PROJECTION,
  HOUSE_2024,
  RESULTS_2026,
  TWO_PARTY_MARGIN_2024,
} from '../lib/methodologyFacts';
import type { ProjectionMeta, ResultsPayload } from '../lib/types';

interface MethodologyProps {
  // Kept for symmetry with the route definition; the page reads its figures
  // from lib/methodologyFacts.
  meta?: ProjectionMeta;
}

const REPO = 'https://github.com/axelhufford/the-proportional-house';
const DOWNBALLOT = 'https://www.the-downballot.com/p/the-downballots-calculations-of-presidential';

export function Methodology(_props: MethodologyProps) {
  useDocumentTitle(
    ROUTE_META['/methodology'].title,
    ROUTE_META['/methodology'].description,
    ROUTE_META['/methodology'].canonicalPath,
  );

  // The 2026 vote can still move slightly until the last states certify.
  const [vote2026, setVote2026] = useState<{ voteMargin: number; pr: { d: number; r: number } }>(RESULTS_2026);
  useEffect(() => {
    fetchJson<ResultsPayload>('/data/results_2026.json')
      .then(({ national }) => {
        if (national.two_party_d_margin_points == null || national.under_pr.pending_seats) return;
        setVote2026({
          voteMargin: national.two_party_d_margin_points,
          pr: { d: national.under_pr.d_seats, r: national.under_pr.r_seats },
        });
      })
      .catch(() => {});
  }, []);

  const epsilon = POLLING_ERROR.meta.epsilon_points;
  const { ballotMargin, likelyVoterMargin, baselineMargin, swing, pr, range, california, pennsylvania } =
    FINAL_PROJECTION;
  // Positive = the vote was more Democratic than the polls.
  const miss2026 = vote2026.voteMargin - ballotMargin;
  const outsideRange = vote2026.pr.d < range.dLow || vote2026.pr.d > range.dHigh;

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-10">
      <MethodologyToc />
      <article className="min-w-0 max-w-3xl prose-stone text-stone-800 leading-relaxed [&_code]:[overflow-wrap:anywhere]">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">Methodology</h1>
      <p className="mt-3 text-stone-600">
        This page explains how the site divides each state’s House seats by proportional
        representation (PR), where the 2026 results come from, how the final pre-election projection
        was made, and what the limits are.
      </p>

      <Section id="short-version" title="The short version">
        <p>
          The 2026 results and the past elections use real votes, so only step 5 applies to them. The
          final projection used all five steps.
        </p>
        <ol className="list-decimal pl-6 space-y-2">
          <li>Start with each state’s 2024 House vote, counting only Democratic and Republican votes (the two-party vote).</li>
          <li>Average recent generic-ballot polls, which ask which party’s House candidate people would vote for.</li>
          <li>Subtract the 2024 national House margin from that average. The difference is the <em>swing</em>.</li>
          <li>Move each state’s vote by the swing, multiplied by its <em>elasticity</em>: how far the state moved between the 2020 and 2024 presidential elections compared with the nation.</li>
          <li>Divide the state’s seats by the resulting vote shares with the Sainte-Laguë method, a standard formula for turning votes into whole seats.</li>
        </ol>
      </Section>

      <Section id="data-sources" title="Data sources">
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>2026 results.</strong> The Associated Press count as published by NBC News until a
            state certifies, then the state’s official results. See{' '}
            <a className="underline" href="#election-day">The final projection and the 2026 results</a>.
          </li>
          <li>
            <strong>2024 House vote.</strong>{' '}
            <Ext href="https://history.house.gov/Institution/Election-Statistics/2024election/">
              U.S. House Clerk, <em>Statistics of the Presidential and Congressional Election of November 5, 2024</em>
            </Ext>{' '}
            (published March 10, 2025). State totals are from the table on page 86. The national margin
            was {fmtMargin(baselineMargin)} as a share of all votes, or{' '}
            {fmtMargin(TWO_PARTY_MARGIN_2024)} counting only the two major parties.
          </li>
          <li id="retrospectives" className="scroll-mt-24">
            <strong>House elections from 2016 to 2022.</strong>{' '}
            <Ext href="https://doi.org/10.7910/DVN/IG0UN2">
              MIT Election Data and Science Lab, <em>U.S. House 1976–2024</em>
            </Ext>. For each election we add up the Democratic and Republican votes in each state and
            count each district’s winner. These years use the votes as cast, so the results are
            approximate in states with many uncontested races. In North Dakota in 2022 no Democrat ran,
            so the seat goes to the Republican. The 2024 figures come from the Clerk and adjust three
            races, as described under{' '}
            <a className="underline" href="#limitations">Assumptions and limitations</a>.
          </li>
          <li>
            <strong>Generic-ballot polls.</strong>{' '}
            <Ext href="https://www.natesilver.net/p/generic-ballot-average-2026-nate-silver-bulletin-congress-polls">
              Silver Bulletin’s public poll database
            </Ext>{' '}
            (Nate Silver). Its margins are already adjusted for polling firms that lean toward one
            party. We average the last 30 days of polls. A poll’s weight halves every 14 days. Larger
            samples count more, and polls of likely voters count more than polls of registered voters or
            all adults.
          </li>
          <li id="ballot-variants" className="scroll-mt-24">
            <strong>Likely-voter polls.</strong> Until the election, the home page could also show the
            projection with an average of likely-voter polls only. That average ended at{' '}
            {fmtMargin(likelyVoterMargin)}, against {fmtMargin(ballotMargin)} for all polls. It is our
            own calculation, not Silver Bulletin’s likely-voter-adjusted average. Both averages are still
            in <a className="underline" href="#api">the API</a>.
          </li>
          <li>
            <strong>Presidential votes by congressional district.</strong>{' '}
            <Ext href={DOWNBALLOT}>The Downballot</Ext>. Used for elasticity and for the adjusted 2024
            races.
          </li>
        </ul>
      </Section>

      <Section id="the-math" title="The math, written out">
        <p>Each state’s two-party Democratic share in 2024 is <code>d_share = D / (D + R)</code>. The national swing is:</p>
        <Formula lines={['swing = generic_ballot_margin − national_margin_2024']} />
        <p>
          Both margins are in points, and a positive number is a Democratic lead. In the final projection
          the generic ballot was {fmtMargin(ballotMargin)} and the 2024 margin was{' '}
          {fmtMargin(baselineMargin)}, a swing of {swing.toFixed(1)} points toward Democrats.
        </p>
        <p>
          States do not all move by the same amount. California moved about 9 points toward Republicans
          between the 2020 and 2024 presidential elections, while Pennsylvania moved about 3. A state’s{' '}
          <em>elasticity</em> is its change in margin between those two elections divided by the national
          change.
        </p>
        <Formula
          lines={[
            'state_swing = national_swing × elasticity_state',
            'projected_d_share = baseline_d_share + (state_swing / 2 / 100)',
            'projected_r_share = baseline_r_share − (state_swing / 2 / 100)',
          ]}
        />
        <p>
          California’s elasticity is {california.elasticity.toFixed(2)}, so its swing was{' '}
          {california.swing.toFixed(1)} points (these figures are rounded). That gave Democrats {california.dSeatsFinal} of the
          state’s 52 seats, up from {california.dSeats2024} when the same formula is applied to the 2024
          vote, the largest gain of any state. Pennsylvania’s elasticity is{' '}
          {pennsylvania.elasticity.toFixed(2)}, so its swing was about half the national one,{' '}
          {pennsylvania.swing.toFixed(1)} points.
        </p>
        <p>
          Elasticities come from averages of presidential margins by congressional district from{' '}
          <Ext href={DOWNBALLOT}>The Downballot</Ext>. They are limited to between 0.3 and 2.0, because a
          state that barely moved, or moved against the national trend, would otherwise get an extreme or
          negative value.
        </p>
        <p>
          The swing is divided by 2 because a change of N points in the margin moves each party’s share by
          N/2 points. Shares are kept between 0.1% and 99.9%.
        </p>
      </Section>

      <Section id="sainte-lague" title="The Sainte-Laguë method, with a calculator">
        <p>
          The method divides each party’s votes by 1, 3, 5, 7 and so on, then gives the seats to the
          largest results. A 10-seat state that votes 60% to 40% splits 6-4.
        </p>
        <p>
          Sainte-Laguë does not favor large or small parties, which is why the site uses it. D’Hondt
          slightly favors larger parties. Hamilton (largest remainder) gives the same result as
          Sainte-Laguë when there are two parties.
        </p>
        <p>
          The <Link to="/electoral-college" className="underline hover:text-brand-navy">Proportional
          Electoral College</Link> page uses the same formula to divide each state’s electoral votes, and
          counts every candidate there, not only the two major parties.
        </p>
        <p>Try it below. The site uses the same calculation.</p>
        <div className="not-prose mt-4">
          <SainteLagueDemo />
        </div>
      </Section>

      <Section id="sandbox-view" title="The Sandbox">
        <p>
          The home page shows the 2026 results, and the{' '}
          <Link to="/retrospective" className="underline hover:text-brand-navy">Retrospective map</Link>{' '}
          shows the elections from 2016 to 2024. The{' '}
          <Link to="/sandbox" className="underline hover:text-brand-navy">Sandbox</Link> lets you change
          four assumptions. The map, the national totals and every state update as you do. One-click
          examples at the top set up common scenarios.
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>National vote</strong>: set the generic-ballot margin from R+15 to D+15. It starts at
            the final projection’s {fmtMargin(ballotMargin)}.
          </li>
          <li>
            <strong>Parties</strong>: add up to three, using Progressive Left, America First or one you
            define.
          </li>
          <li>
            <strong>How seats are awarded</strong>: choose Pure PR (with the Sainte-Laguë, D’Hondt or
            Hamilton formula), multi-member districts or mixed-member proportional. See{' '}
            <a className="underline" href="#methods">Allocation methods</a>.
          </li>
          <li>
            <strong>House size</strong>: keep 435, use the Wyoming Rule (573) or the cube root (692), or
            set any size up to 800. See <a className="underline" href="#house-size">House size</a>.
          </li>
        </ul>
        <p>
          A table below the controls compares the seat totals under each method with your settings. Two
          methods can have the same national total and still differ in some states. The page’s address
          stores your settings, so you can share a scenario by copying the link.
        </p>

        <h3 className="font-serif text-lg text-brand-navy mt-6 mb-2">Adding parties</h3>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>Progressive Left</strong> (green) starts at 6% of the national vote, with 85% of it
            drawn from Democrats and 15% from Republicans.
          </li>
          <li>
            <strong>America First</strong> (gold) starts at 8%, with 85% of it drawn from Republicans and
            15% from Democrats.
          </li>
          <li>
            <strong>Custom</strong>: choose the name, color, vote share and where the votes come from.
          </li>
        </ul>
        <p>
          You can change where any added party’s votes come from. A party must reach a minimum share of a
          state’s vote, the threshold, to win seats there. It is 5% unless you change it, the same as in
          Germany and New Zealand. Votes for parties below it are set aside, and the seats are divided
          among the rest.
        </p>
        <p>
          On the map, each state takes the color of the party with the most seats. Stripes show that a
          smaller party also wins seats there.
        </p>
        <p>
          <strong>An added party gets the same share in every state.</strong> Real parties are stronger in
          some regions, but we have no state-level data to model that.
        </p>
        <p>
          Added parties appear only in the Sandbox. The other House pages, the API and the downloads count
          only Democratic and Republican votes.
        </p>
      </Section>

      <Section id="methods" title="Allocation methods">
        <p>
          The Sandbox offers three kinds of system. In MMD-3 and MMD-5 the number is the district size in
          seats. In MMP-50 it is the percentage of seats filled by single-member districts. Sliders change
          both: districts from 2 to 10 seats, and a single-member share from 10% to 90%.
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>Pure PR.</strong> Each state’s seats are divided by its statewide vote. The rest of the
            site uses this method.
          </li>
          <li>
            <strong>Multi-member districts (MMD).</strong> Each state is split into districts that elect
            several members, with PR inside each one. Ireland uses districts of three to five seats, and
            the Illinois House used three-seat districts from 1870 to 1980. Small districts leave less room
            for smaller parties: a third party usually needs about 14–20% of the vote to win one of three
            seats, and about 9–11% to win one of five. Larger districts are usually more proportional, and
            10-seat districts are close to statewide PR. Districts with an even number of seats often split
            evenly: with two seats, a party needs more than 75% of the two-party vote to win both.
          </li>
          <li>
            <strong>Mixed-member proportional (MMP).</strong> Some seats are filled by single-member
            districts and the rest from party lists, which bring each party up toward its share of the
            vote. Voters still have a local member. For the district seats we use each state’s 2024
            delegation. Germany and New Zealand use versions of this system. With the 2024 vote, MMP-50
            gives the same national total as Pure PR.
          </li>
        </ul>
        <p>
          <strong>MMD limits:</strong> the model assumes every district in a state votes like the state as
          a whole. Real districts differ, so actual results could be more or less proportional.
        </p>
        <p>
          <strong>MMP limits:</strong> if a party already wins more district seats than its share of the
          vote, the lists may not fully correct it, because the total number of seats is fixed. No seats
          are added beyond the House size you choose. Added parties win list seats only.
        </p>

        <h3 className="font-serif text-lg text-brand-navy mt-6 mb-2">
          PR formulas: Sainte-Laguë, D’Hondt and Hamilton
        </h3>
        <p>
          PR needs a rule for turning vote shares into whole seats. The Sandbox offers three. With two
          parties, Sainte-Laguë and Hamilton give the same result, and D’Hondt differs by at most one seat
          in any state in every election shown on this site. The choice matters more when smaller parties
          compete.
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>Sainte-Laguë</strong> (used here). Votes are divided by 1, 3, 5, 7 and so on. It does
            not favor large or small parties. Germany, New Zealand, Sweden, Norway and Denmark use versions
            of it.
          </li>
          <li>
            <strong>D’Hondt</strong>. Votes are divided by 1, 2, 3, 4 and so on. The divisors rise more
            slowly than in Sainte-Laguë, which helps larger parties win the last seats. Spain, Portugal,
            Belgium and the Netherlands use it. A 12-seat state that votes 62% to 38% splits <span className="whitespace-nowrap">7-5</span> under
            Sainte-Laguë and <span className="whitespace-nowrap">8-4</span> under D’Hondt.
          </li>
          <li>
            <strong>Hamilton (largest remainder)</strong>. Each party gets the whole number of seats its
            share earns, and leftover seats go to the largest fractions. Congress once used it to divide
            House seats among states. Adding a seat to the House could cost a state a seat, which is known
            as the Alabama paradox.
          </li>
        </ul>
      </Section>

      <Section id="house-size" title="House size: why 435?">
        <p>
          The House has been fixed at <strong>435 seats</strong> by a 1929 law, not by the Constitution.
          Congress acted after it failed to reapportion seats following the 1920 census, the only time that
          has happened. Before then the House usually grew with the population.
        </p>
        <p>
          <strong>What a larger House changes.</strong> Each member would represent fewer people, and under
          statewide PR a state’s seats would usually match its vote more closely. The Sandbox lets you test any size
          from 435 to 800 seats, with two proposals built in:
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>Wyoming Rule</strong> (573 seats). The average district would have as many people as the
            smallest state. With the 2020 census, that is 331 million ÷ 578,000. The{' '}
            <em>Equal Voices Act</em> (
            <Ext href="https://www.congress.gov/bill/118th-congress/house-bill/643">H.R. 643</Ext>),
            introduced by Rep. Sean Casten in 2023, was based on this rule. His 2025 version (
            <Ext href="https://www.congress.gov/bill/119th-congress/house-bill/4125">H.R. 4125</Ext>) used
            one seat per 500,000 people instead.
          </li>
          <li>
            <strong>Cube root rule</strong> (692 seats). Rein Taagepera and Matthew Shugart observed in{' '}
            <em>Seats and Votes</em> (1989) that the size of a legislature tends to be close to the cube
            root of the population. With the 2020 census, that is <code>∛331 million</code>. Each member
            would represent about 478,000 people, down from about 761,000 at 435.
          </li>
        </ul>
        <p>
          <strong>Dividing seats among states.</strong> The Sandbox uses the Huntington-Hill method, which
          the House has used since 1941. Every state gets one seat, then each remaining seat goes to the
          state with the highest value of <code>population / √(n × (n+1))</code>, where <em>n</em> is the
          number of seats it already has.
        </p>
        <p>
          <strong>Comparing with 2024.</strong> A larger House gives both parties more seats, so the Sandbox
          first scales the 2024 delegations to the size you choose. The difference it shows is the change in
          balance between the parties, not the added seats. The “As elected” row in the comparison table
          always shows the 435 seats elected in 2024.
        </p>
        <p>
          <strong>MMP in a larger House.</strong> We don’t know how new districts would vote, so we keep
          each state’s 2024 ratio. A state that elected 8 Democrats and 4 Republicans would start from 11
          and 5 if it grew to 16 seats.
        </p>
      </Section>

      <Section id="the-reveal" title="How much proportional representation changes the national total">
        <p>
          The final projection put a proportional House at <Split {...pr} />, against the{' '}
          <Split {...HOUSE_2024.elected} /> elected in 2024. That gain came from the polls. Applied
          to the 2024 vote itself, proportional representation gives <Split {...HOUSE_2024.pr} />, two seats
          from the actual result.
        </p>
        <p>
          The national effect can be small because state differences offset each other. In 2024 Democrats won
          a larger share of seats than votes in California and Illinois, and Republicans did in Florida and
          North Carolina. The differences do not always cancel: in 2016 proportional representation would
          have moved 20 seats toward Democrats. The{' '}
          <Link to="/" className="underline hover:text-brand-navy">home page</Link> shows the 2026
          difference.
        </p>
        <p>
          Differences within states are often larger. In 16 of the 27 states with more than five seats, the
          delegation elected in 2024 was at least two seats away from a proportional one. The{' '}
          <Link className="underline hover:text-brand-navy" to="/rankings#most-distorted-today">
            state rankings
          </Link>{' '}
          show the delegations elected in 2026.
        </p>
      </Section>

      <Section id="election-day" title="The final projection and the 2026 results">
        <p>
          The projection was updated daily until the election. The last version was published on November 2,
          2026, at 9:30 PM ET and locked at 5 AM ET on November 3. It has not been recalculated since. Poll
          databases are revised later, so a new calculation could give a number the site never showed.
        </p>
        <p>
          The projection carries a SHA-256 hash, a fingerprint of its contents, so anyone can check that it
          has not changed. The hash is in <code>meta.election.final_projection</code> in{' '}
          <a className="underline" href="/data/projection.json"><code>/data/projection.json</code></a>, and
          the <Ext href={`${REPO}/blob/main/data-pipeline/freeze.py`}>code that computes it</Ext> is public.
          The projection-over-time chart on the home page ends on that version.
        </p>
        <p>
          Each state’s 2026 results are provisional until the state certifies them. Every state shows its
          status and source.
        </p>
        <p>
          <strong>Vote totals.</strong> Before a state certifies, its totals are the Associated Press count
          as published by NBC News, added up across its districts. Each update is compared with the last one,
          and a state is held for review if its count falls, its turnout is implausible, or its margin moves
          sharply on few new votes. After certification, the state’s official results replace the count.
          Louisiana is measured by its November 3 vote. Its December 12 runoff decided who holds two seats,
          but the runoff votes are not counted, so every state is measured on the same day’s vote.
        </p>
        <p>
          <strong>Race calls.</strong> A race was marked as called when any one of these called it: the
          Associated Press, Decision Desk HQ, NBC, CNN, ABC, CBS or Fox News. Each call is recorded with its
          source, time and a link.
        </p>
        <p>
          The files are public:{' '}
          <Ext href={`${REPO}/blob/main/data-pipeline/results/house_2026.csv`}>vote totals by state</Ext>,{' '}
          <Ext href={`${REPO}/blob/main/data-pipeline/results/certifications_2026.csv`}>state certifications</Ext>{' '}
          and{' '}
          <Ext href={`${REPO}/blob/main/data-pipeline/results/race_calls_2026.csv`}>race calls by district</Ext>.
        </p>
      </Section>

      <Section id="polling-uncertainty" title="How far off were the polls?">
        <p>
          The projection depended on the polls being right. To show how much that mattered, we also ran it
          with the national margin moved {epsilon} points in each direction, the typical miss in the House
          elections from 2016 to 2024. This is a range, not a probability.
        </p>
        <p>
          For the final projection that range was{' '}
          <strong className="whitespace-nowrap">D {range.dLow}–{range.dHigh}</strong>{' '}
          (R {range.rLow}–{range.rHigh}). The final polls had {fmtMargin(ballotMargin)}, and the 2026 vote
          was {fmtMargin(vote2026.voteMargin)}, a miss of {Math.abs(miss2026).toFixed(1)} points: the polls
          understated {miss2026 >= 0 ? 'Democrats' : 'Republicans'}. Proportional representation of that
          vote gives <Split {...vote2026.pr} />, {outsideRange ? 'outside' : 'inside'} the range.
        </p>
        <p>
          The {epsilon}-point figure is the root-mean-square difference between the final RealClearPolitics
          average and the national House margin in five elections:
        </p>
        <ScrollArea label="Polling miss by election">
          <table className="w-full text-sm border border-stone-200 rounded">
            <thead className="text-xs uppercase tracking-wider text-stone-500 bg-stone-50">
              <tr>
                <th scope="col" className="text-left px-3 py-2">Election</th>
                <th scope="col" className="text-right px-3 py-2">Final polling average</th>
                <th scope="col" className="text-right px-3 py-2">Actual House margin</th>
                <th scope="col" className="text-right px-3 py-2">Miss</th>
              </tr>
            </thead>
            <tbody>
              {POLLING_ERROR.cycles.map((c) => (
                <tr key={c.year} className="border-t border-stone-200">
                  <th scope="row" className="px-3 py-2 text-left font-normal">{c.year}</th>
                  <td className="text-right px-3 py-2 tabular-nums">
                    <Ext href={c.final_average_source_url}>{fmtMargin(c.final_average_d_margin)}</Ext>
                  </td>
                  <td className="text-right px-3 py-2 tabular-nums">{fmtMargin(c.actual_d_margin)}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{fmtSigned(c.error_points, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
        <p className="text-sm text-stone-600">
          Polling averages link to Internet Archive copies from Election Day. Actual margins for 2016 to 2022
          are two-party, from the MIT Election Data and Science Lab. The 2024 margin is the one the swing
          starts from, a share of all House votes in the Clerk’s statistics; the two-party figure is{' '}
          {fmtMargin(TWO_PARTY_MARGIN_2024)}. A positive miss means the polls overstated Democrats. Four of the
          five misses were positive, but five elections are too few to justify correcting for it.
        </p>
        <p>
          The range covers only polling error. It does not cover errors in the swing and elasticity model, or
          local effects such as candidates and turnout.
        </p>
      </Section>

      <Section id="limitations" title="Assumptions and limitations">
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <strong>Votes cast under today’s rules.</strong> People voted in single-member districts, and
            some had only one major party to choose from. Under proportional representation, parties might
            run candidates everywhere, more parties might compete, and turnout could change. The results
            show how the same votes would be divided, not how an election under PR would turn out.
          </li>
          <li>
            <strong>One change behind each elasticity.</strong> A state’s elasticity comes only from its
            change between the 2020 and 2024 presidential elections. A local event in either year can distort
            it.
          </li>
          <li>
            <strong>One-party races.</strong> In races without both a Democrat and a Republican, the
            House vote says little about a district’s balance. In three districts (LA-4, WA-4 and WA-9) the
            2024 figures replace the House vote with the 2024 presidential vote from{' '}
            <Ext href={DOWNBALLOT}>The Downballot</Ext>. Using the House votes cast in those districts instead
            would not change any state’s seats. Other one-party races, including several in
            Massachusetts, are counted as cast, which overstates that party’s share of the state’s vote. A race
            with no recorded vote, such as FL-20, adds nothing to the state’s total.
            In 2026, 18 races lacked a Democrat or a Republican, including 10 in California and 4 in
            Massachusetts. Any votes in them also count as cast.
          </li>
          <li>
            <strong>Vermont in 2024.</strong> The projection’s 2024 baseline replaced Vermont’s House vote
            too, by mistake: a Republican did run there. Mark Coester, listed as “Republican, Libertarian”,
            received 104,451 votes to Becca Balint’s 218,398. Pages about the 2024 election use those votes,
            67.6% to 32.4%. The final projection stays as it was published, starting from 66.0% to 34.0%.
            Either way, Vermont’s one seat goes to the Democrat.
          </li>
          <li>
            <strong>Two parties only.</strong> Votes for other parties and write-ins are left out, except in
            the <Link className="underline" to="/sandbox">Sandbox</Link>, where you can add parties.
          </li>
          <li>
            <strong>The formula is a choice.</strong> D’Hondt slightly favors larger parties. With two parties,
            Hamilton gives the same result as Sainte-Laguë.
          </li>
          <li>
            <strong>No state polls.</strong> Most states had few or no House polls, so the projection moved
            every state with the national average, adjusted by elasticity.
          </li>
          <li id="reconstructed-history" className="scroll-mt-24">
            <strong>The early projection history is reconstructed.</strong> Points before June 2, 2026, were
            not published at the time. We applied the final method to the polls taken up to each date. Two
            things could make them differ from what we would have published: Silver Bulletin updates its
            adjustments for polling firms, and polls can be added to its database later. These points are labeled
            in the data, and in the chart when you point at one.
          </li>
        </ul>
      </Section>

      <Section id="api" title="API and data downloads">
        <p>
          The final projection is available through a public API. The 2026 results are not in the API; they are
          in <a className="underline" href="/data/results_2026.json"><code>/data/results_2026.json</code></a>.
          The <Link to="/retrospective" className="underline hover:text-brand-navy">Retrospective map</Link> and
          the <Link to="/sandbox" className="underline hover:text-brand-navy">Sandbox</Link> have CSV and JSON
          download buttons. Each file is named for what it holds: the final projection, a past election or a
          Sandbox scenario, which is marked as hypothetical.
        </p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <a className="underline" href="/api/v1/projection.json"><code>GET /api/v1/projection.json</code></a>:
            the final projection.
            <ul className="mt-2 list-disc pl-5 space-y-1.5">
              <li>
                <code>phase</code> is <code>projection</code> before an election, <code>counting</code> from
                Election Day until every state certifies, and <code>results</code> after that. In the last two,
                the projection figures are the{' '}
                <a className="underline" href="#election-day">final projection</a>, not a current one.{' '}
                <code>election</code> gives the election date and the time the projection was locked.
              </li>
              <li>
                <code>states</code> has one entry per state, with seats and vote shares.{' '}
                <code>national</code> has the totals. In both, <code>actual</code> is the delegation elected in
                November 2024, not the current House or the 2026 result.
              </li>
              <li>
                <code>national.projected_range</code> is the{' '}
                <a className="underline" href="#polling-uncertainty">polling-error range</a>, and{' '}
                <code>national.majority_tipping</code> is the national margin at which the majority changes
                hands.
              </li>
              <li>
                <code>polling</code> has the polling average, the number of polls, the 2024 margin and the swing.{' '}
                <code>polling.variants</code> adds the likely-voter average.
              </li>
              <li>
                <code>closest_flips</code> lists the seats that would change hands with the smallest change in the
                national margin.
              </li>
              <li>
                <code>current_composition</code> is the sitting House, including vacancies, from the House
                Clerk, as of the date it gives.
              </li>
              <li>
                <code>api_version</code>, <code>generated_at</code> (when the projection was published),{' '}
                <code>method</code> and <code>data_source</code> describe the file.
              </li>
            </ul>
            <p className="mt-2">
              <code>election</code>, <code>projected_range</code>, <code>majority_tipping</code>,{' '}
              <code>variants</code>, <code>closest_flips</code> and <code>current_composition</code> are left out
              when there is no data for them.
            </p>
          </li>
          <li>
            <a className="underline" href="/api/v1/projection.csv"><code>GET /api/v1/projection.csv</code></a>:
            the same projection with one row per state, in order of postal code. The columns are{' '}
            <code>code, name, fips, total_seats, actual_D, actual_R, projected_D, projected_R, swing,
            vote_share_2024_D, vote_share_2024_R, vote_share_projected_D, vote_share_projected_R</code>. Here{' '}
            <code>swing</code> is the change in Democratic seats, <code>projected_D</code> minus{' '}
            <code>actual_D</code>.
          </li>
          <li>
            <a className="underline" href="/api/v1/history.json"><code>GET /api/v1/history.json</code></a>:
            the projection over time. <code>points</code> has one entry per date with the generic-ballot margin,
            the swing and the seats under Pure PR, MMD-3, MMD-5 and MMP-50. <code>reconstructed</code> is true for{' '}
            <a className="underline" href="#reconstructed-history">dates filled in later</a>.
          </li>
        </ul>
        <p className="text-sm text-stone-600">
          <strong>Caching:</strong> JSON responses for 5 minutes; browsers may keep the CSV for up to 4 hours.{' '}
          <strong>Access:</strong> any website can request the data directly (CORS is open).{' '}
          <strong>Version:</strong> existing fields will not change in v1. Any breaking change will use{' '}
          <code>/api/v2/</code>.
        </p>
        <p className="text-sm text-stone-600">
          <strong>License:</strong> the data is free to reuse with credit under{' '}
          <Ext href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Ext>. The site’s source code is{' '}
          <Ext href={`${REPO}/blob/main/LICENSE`}>MIT-licensed</Ext>. Suggested citation: “The Proportional House
          (proportionalhouse.org), accessed [date].”
        </p>
      </Section>

      <Section id="embeds" title="Embeds">
        <p>Two views can be placed in a story or post:</p>
        <ul className="list-disc pl-6 space-y-2">
          <li>
            <code>/embed/national</code>: the map and national totals. With nothing added it shows the final
            projection.
            <ul className="mt-2 list-disc pl-5 space-y-1.5">
              <li><code>?view=results</code> shows the 2026 results.</li>
              <li>
                <code>?view=retrospective</code> shows 2024. Add <code>&amp;year=2016</code>, <code>2018</code>,{' '}
                <code>2020</code> or <code>2022</code> for an earlier election.
              </li>
              <li>
                <code>?view=sandbox&amp;ballot=3</code> shows a national margin you choose, from{' '}
                <code>-15</code> (R+15) to <code>15</code> (D+15).
              </li>
              <li>
                <code>color=distortion</code>, added to any of these, colors states by how their seats would
                shift.
              </li>
            </ul>
          </li>
          <li>
            <code>/embed/state/ca</code>: one state’s card, with the state’s two-letter postal code in lowercase.
            It shows the final projection. Add <code>?view=results</code> for the 2026 result.
          </li>
        </ul>
        <p>
          The <strong>Embed</strong> button copies this code for the view you’re looking at. It is on the
          Retrospective map, in the Sandbox and in the state panels on the home page.
        </p>
        {/* Rendered from the same builder the Embed buttons copy from, so the
          * docs and the copied snippet can never drift. */}
        <ScrollArea label="Embed code" className="bg-stone-100 rounded">
          <pre className="w-max p-3 text-xs">
            {buildEmbedSnippet('/embed/national?view=results', 'The Proportional House')}
          </pre>
        </ScrollArea>
        <p className="text-sm text-stone-600">The script adjusts the frame’s height to fit its content.</p>
      </Section>

      <Section id="neutrality" title="Why the math doesn’t favor one side">
        <p>
          The calculation treats both parties the same way. If the Democratic and Republican votes were swapped,
          the seats would be too, apart from exact ties.
        </p>
        <p>Source code: <Ext href={REPO}>github.com/axelhufford/the-proportional-house</Ext>.</p>
      </Section>
      </article>
    </div>
  );
}

// Table-of-contents entries — keep in sync with the <Section id=…> values + order.
const SECTIONS: { id: string; label: string }[] = [
  { id: 'short-version', label: 'The short version' },
  { id: 'data-sources', label: 'Data sources' },
  { id: 'the-math', label: 'The math' },
  { id: 'sainte-lague', label: 'Sainte-Laguë' },
  { id: 'sandbox-view', label: 'The Sandbox' },
  { id: 'methods', label: 'Allocation methods' },
  { id: 'house-size', label: 'House size' },
  { id: 'the-reveal', label: 'National effect' },
  { id: 'election-day', label: '2026 results' },
  { id: 'polling-uncertainty', label: 'Polling error' },
  { id: 'limitations', label: 'Assumptions and limits' },
  { id: 'api', label: 'API and downloads' },
  { id: 'embeds', label: 'Embeds' },
  { id: 'neutrality', label: 'Why it’s neutral' },
];

/**
 * Page table of contents. Sticky rail on lg+ (first column of the page grid);
 * a collapsible "On this page" on mobile. Links are in-page hashes; the global
 * ScrollManager scrolls to them and each Section has scroll-mt-24 to
 * clear the masthead. The rail's nav is as tall as the article (h-full), which
 * is what gives the sticky list room to travel.
 */
function MethodologyToc() {
  return (
    <div>
      <details className="lg:hidden mb-6 rounded-xl border border-stone-200 bg-white/70 px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-brand-navy">On this page</summary>
        <ul className="mt-2 space-y-1.5 text-sm">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-stone-600 hover:text-brand-navy transition-colors">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </details>
      <nav aria-label="On this page" className="hidden lg:block h-full">
        <div className="sticky top-24">
          <div className="text-xs uppercase tracking-wider text-stone-500 font-medium mb-2">On this page</div>
          <ul className="space-y-0.5 text-sm border-l border-stone-200">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="block -ml-px border-l border-transparent pl-3 py-1 text-stone-600 hover:text-brand-navy hover:border-brand-navy transition-colors"
                >
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </div>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-24">
      <h2 className="font-serif text-xl sm:text-2xl font-medium text-brand-navy tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

/** Formulas, one per line; a line too long for a phone wraps with an indent. */
function Formula({ lines }: { lines: string[] }) {
  return (
    <pre className="bg-stone-100 rounded p-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
      {lines.map((line) => (
        <span key={line} className="block pl-[2ch] -indent-[2ch]">
          {line}
        </span>
      ))}
    </pre>
  );
}

/** A link to another site, opened in a new tab. */
function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="underline hover:text-brand-navy" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/** A seat split, kept on one line: "D 240 / R 195". */
function Split({ d, r }: { d: number; r: number }) {
  return (
    <strong className="whitespace-nowrap">
      D {d} / R {r}
    </strong>
  );
}
