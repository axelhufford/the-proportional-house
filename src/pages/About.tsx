import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ROUTE_META, SITE_ORIGIN } from '../lib/routeMeta';

/**
 * /about — short About section + FAQ. Two purposes:
 *   1. Trust signal: tells journalists and skeptics who built this and why.
 *   2. FAQPage JSON-LD: lets Google show the Q&As directly under search results.
 *
 * The FAQs use <details>/<summary> so the markup is accessible and works
 * without JS. The same Q&A content is mirrored in the FAQPage schema below
 * (kept in sync via the FAQS array — single source of truth).
 */
interface FaqItem {
  q: string;
  a: string;
  /** Optional in-app link rendered as a CTA below the answer (the answer text
   *  itself is a plain string so it can mirror cleanly into the FAQ JSON-LD). */
  link?: { to: string; label: string };
}

const FAQS: FaqItem[] = [
  {
    q: 'What is proportional representation?',
    a: 'Proportional representation (PR) means a party’s share of seats roughly matches its share of the vote. Today each U.S. House district elects one member, and votes for the losing candidates elect no one. Under PR, a state’s seats are divided by vote share: in a 10-seat state that votes 60% Democratic and 40% Republican, Democrats win 6 seats and Republicans win 4.',
  },
  {
    q: 'Why does it matter for the U.S. House?',
    a: 'Single-member districts can turn a small change in votes into a large change in seats, and district lines can give a party many more seats than its share of the vote. Under statewide PR, seats follow votes, and district lines no longer affect how many seats each party wins. The site shows the size of that gap in every state.',
  },
  {
    q: 'What would the U.S. House look like under proportional representation?',
    a: 'The home page shows the answer for 2026: the House voters elected, next to the House the same votes would have produced if each state had divided its seats in proportion to its two-party vote. The map and state pages show the same comparison for each state, and the retrospectives cover 2016 to 2024. The final pre-election projection, made from polls, also stays on the site so it can be compared with the outcome.',
    link: { to: '/', label: 'See the 2026 results →' },
  },
  {
    q: 'Is this what would happen under proportional representation?',
    a: 'Not necessarily. The site divides the votes people cast in single-member districts, where some had only one major party to choose from. Under proportional representation, parties might run candidates everywhere, more parties might compete, and turnout could change. The results show how the same votes would be divided, not how an election under PR would turn out.',
    link: { to: '/methodology#limitations', label: 'Assumptions and limitations →' },
  },
  {
    q: 'Where does the data come from?',
    a: 'The 2026 vote totals are the Associated Press count as published by NBC News until a state certifies, then the state’s official results. The 2024 results come from the U.S. House Clerk, and the 2016 to 2022 results from the MIT Election Data and Science Lab. The final projection also used generic-ballot polls from Silver Bulletin’s public database and presidential votes by congressional district from The Downballot. The Methodology page links to every source.',
    link: { to: '/methodology#data-sources', label: 'See the sources →' },
  },
  {
    q: 'How are the 2026 results counted and checked?',
    a: 'Until a state certifies, its totals are the Associated Press count as published by NBC News, added up across its districts. Each update is checked automatically, and anything unusual, such as a count that goes down, is held until a person reviews it. Once a state certifies, its official results are used. A race was marked as called when any one of these news organizations called it: the Associated Press, Decision Desk HQ, NBC, CNN, ABC, CBS or Fox News. The project’s public repository records who made each call and when, with a link.',
    link: { to: '/methodology#election-day', label: 'More on the 2026 results →' },
  },
  {
    q: 'How did the final projection turn polls into seats?',
    a: 'In four steps. It started with each state’s two-party House vote in 2024. It measured the gap between the average of generic-ballot polls, which ask which party’s House candidate people would vote for, and the 2024 national margin. It moved each state’s vote by that gap, adjusted for how much the state had moved from 2020 to 2024 compared with the nation. Then it divided each state’s seats by the new shares using the Sainte-Laguë method, a standard formula for turning votes into whole seats, and added up the states. It did not model individual districts.',
    link: { to: '/methodology', label: 'Read the full methodology →' },
  },
  {
    q: 'Was the projection a forecast of the 2026 election?',
    a: 'No. It did not estimate who would win any district or which party would control the House. It showed what the House would look like if the vote matched the polls and every state divided its seats in proportion to its vote. It was published on November 2, 2026, and has not changed since.',
  },
  {
    q: 'How often is the site updated?',
    a: 'The final projection does not change. The 2026 results change only when a state certifies or corrects its count.',
  },
  {
    q: 'Is this partisan?',
    a: 'No. PR moves seats toward whichever party has fewer seats than its share of the vote, and that differs by state. In 2024 Democrats won all five of Connecticut’s seats with 59% of the two-party House vote, and Republicans won all five of Oklahoma’s with 68%. The site does not advocate for either party.',
  },
  {
    q: 'What is the Sandbox for?',
    a: 'It is a what-if calculator. You can change the national vote margin (R+15 to D+15), add up to three parties, choose how seats are awarded, and set the size of the House (435 to 800 seats). The map, totals and state panels update as you go, and a table compares the methods. The page’s address stores your settings, so you can share a scenario by copying the link. The Sandbox starts from the final pre-election projection and compares with the House elected in 2024.',
    link: { to: '/sandbox', label: 'Open the Sandbox →' },
  },
  {
    q: 'Can I see what would happen with a third or fourth party?',
    a: 'Yes. The Sandbox can add up to three parties. Two are ready-made: Progressive Left, which draws mostly from Democrats, and America First, which draws mostly from Republicans. You can also create your own and set its name, color, vote share and which party its votes come from. A party must reach a minimum share of a state’s vote, 5% unless you change it, to win seats there. The other House pages count only Democratic and Republican votes.',
  },
  {
    q: 'What’s the difference between Pure PR, MMD, and MMP?',
    a: 'They are different ways to make a delegation more proportional. Pure PR divides all of a state’s seats by its statewide vote. Multi-member districts (MMD) split a state into districts that each elect several members, with PR inside each one. The number is the district size, so MMD-3 means three-seat districts; larger districts are usually more proportional. A third party usually needs about 14–20% of the vote to win a seat in a three-seat district, and about 9–11% in a five-seat district. Ireland elects three to five members per district, and the Illinois House elected three from 1870 to 1980. Mixed-member proportional (MMP) keeps some single-member districts and fills the rest from party lists, so that each party’s total comes close to its share of the vote. The number is the percentage of district seats, so MMP-50 is half and half. Germany and New Zealand use versions of it.',
    link: { to: '/methodology#methods', label: 'More on each method →' },
  },
  {
    q: 'Why are there multiple PR formulas (Sainte-Laguë, D’Hondt, Hamilton)?',
    a: 'PR needs a rule for turning vote shares into whole seats, and there are several. Sainte-Laguë, the one used here, does not favor large or small parties; Germany, New Zealand, Sweden and Norway use versions of it. D’Hondt slightly favors larger parties; Spain, Portugal and Belgium use it. In a 12-seat state that votes 62% to 38%, D’Hondt gives 8-4 and Sainte-Laguë gives 7-5. Hamilton, also called largest remainder, gives each party the whole number of seats its share earns, then hands out the leftover seats by largest fraction. It can behave oddly: adding a seat to a legislature can cost a state a seat, known as the Alabama paradox. With two parties, Hamilton and Sainte-Laguë give the same result, and D’Hondt differs by at most one seat in any state in every election shown here. The choice matters more when smaller parties compete.',
  },
  {
    q: 'Why is the House 435 seats?',
    a: 'The number is set by law, not the Constitution. The Permanent Apportionment Act of 1929 fixed it after Congress failed to reapportion seats following the 1920 census. Two well-known proposals would raise it: the Wyoming Rule, which sets the average district at the population of the smallest state (573 seats), and the cube root rule, which sets the House at the cube root of the population (692 seats). You can try both in the Sandbox. Seats are divided among states by the Huntington-Hill method, which Congress uses now.',
    link: { to: '/methodology#house-size', label: 'More on House size →' },
  },
  {
    q: 'Does expanding the House favor one party?',
    a: 'Not by itself. A larger House gives both parties more seats, so the Sandbox scales the 2024 House to the size you choose before comparing. Which party gains then depends on the votes and the allocation method.',
  },
  {
    q: 'Why the House and not the Senate?',
    a: 'Every state elects two senators, and under Article V of the Constitution no state can lose its equal share without its consent. The House is different: single-member districts are required by federal law, which Congress can change.',
    link: { to: '/senate', label: 'See how unequal Senate representation is →' },
  },
  {
    q: 'Could you apply this to the Electoral College?',
    a: 'Yes. A separate page recalculates every presidential election since 1976 as if each state split its electoral votes in proportion to its popular vote, with the same Sainte-Laguë formula. In four of the 13 elections (1992, 1996, 2000 and 2016) no candidate would have reached 270, and the House would have chosen the president.',
    link: { to: '/electoral-college', label: 'See the Proportional Electoral College →' },
  },
  {
    q: 'Does this apply to the federal courts?',
    a: 'Not really: courts do not represent voters. But the federal appeals circuits differ widely in size. The 9th Circuit covers about one in five Americans. The 1st, the smallest apart from the D.C. Circuit, covers about 14 million people, a gap of 4.7 to 1. A separate page maps the circuits by population and judges, with one example of a more even map.',
    link: { to: '/circuits', label: 'See the federal circuit map →' },
  },
  {
    q: 'How are states with only one seat handled?',
    a: 'A single seat can’t be split, so it goes to the party with more of the two-party vote. Six states have one seat: Alaska, Delaware, North Dakota, South Dakota, Vermont and Wyoming. The exception is the Sandbox’s mixed-member model, which may keep the party elected in 2024.',
  },
  {
    q: 'Can I share or cite this?',
    a: 'Yes. Every page has its own link, including each state (for example, proportionalhouse.org/state/tx). Suggested citation: “The Proportional House (proportionalhouse.org), accessed [date].” The data is free to reuse with credit (CC BY 4.0), and the source code is on GitHub.',
    link: { to: '/methodology#api', label: 'Data, API and embeds →' },
  },
];

export function About() {
  useDocumentTitle(
    ROUTE_META['/about'].title,
    ROUTE_META['/about'].description,
    ROUTE_META['/about'].canonicalPath,
  );

  // FAQPage JSON-LD. Mirror of the FAQS array — Google parses the Question
  // and acceptedAnswer fields directly.
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.link ? `${f.a} ${SITE_ORIGIN}${f.link.to}` : f.a,
      },
    })),
  };

  return (
    <article className="max-w-3xl mx-auto px-6 py-8">
      <h1 className="font-serif text-3xl sm:text-4xl font-medium text-brand-navy tracking-tight">
        About
      </h1>

      <section className="mt-5 text-stone-800 leading-relaxed space-y-4">
        <p>
          <strong>The Proportional House</strong> shows what the U.S. House of Representatives would look
          like if each state divided its seats by proportional representation instead of electing one member
          per district. It is non-partisan.
        </p>
        <p>
          For the 2026 results, the site divides each state’s seats by its two-party House vote and compares
          the outcome with the members voters elected. The{' '}
          <Link to="/retrospective" className="underline hover:text-brand-navy">Retrospective map</Link>{' '}
          does the same for 2016 to 2024. The final pre-election projection used polls in place of votes. The{' '}
          <Link to="/methodology" className="underline hover:text-brand-navy">Methodology</Link> page explains
          each step.
        </p>
        <p>
          The <Link to="/rankings" className="underline hover:text-brand-navy">Rankings</Link> page lists the
          states where the delegation elected in 2026 was furthest from the statewide vote.
        </p>
        <p>
          A separate page applies the same idea to the presidency: the{' '}
          <Link to="/electoral-college" className="underline hover:text-brand-navy">
            Proportional Electoral College
          </Link>{' '}
          recalculates every election since 1976 as if each state split its electoral votes by popular vote.
        </p>
        <p className="text-sm text-stone-600 pt-2 border-t border-stone-200/60">
          Built by{' '}
          <a
            href="https://axelhufford.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-brand-navy"
          >
            Axel Hufford
          </a>
          . Source code on{' '}
          <a
            href="https://github.com/axelhufford/the-proportional-house"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-brand-navy"
          >
            GitHub
          </a>
          .
        </p>
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl text-brand-navy tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-4 space-y-2">
          {FAQS.map((faq, i) => (
            <details
              key={i}
              className="group border border-stone-200 rounded-lg bg-white open:shadow-sm"
            >
              <summary className="cursor-pointer list-none px-4 py-3 flex items-center justify-between gap-3 font-medium text-stone-900 hover:bg-stone-50 rounded-lg">
                <span>{faq.q}</span>
                <span
                  aria-hidden="true"
                  className="text-stone-500 transition-transform group-open:rotate-45 text-xl leading-none"
                >
                  +
                </span>
              </summary>
              <div className="px-4 pb-4 text-stone-700 leading-relaxed text-sm">
                {faq.a}
                {faq.link && (
                  <div className="mt-2">
                    <Link to={faq.link.to} className="underline font-medium hover:text-brand-navy">
                      {faq.link.label}
                    </Link>
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
    </article>
  );
}
