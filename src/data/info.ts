/* Everything the page says about Khaleel and his work lives here: plain
   facts, no presentation. Components decide how each one is set. */

/** Weight a project carries on the page.
 *  - feature:  shipped and commercial, with real users
 *  - selected: substantial personal or course work
 *  - index:    coursework and experiments                                  */
export type ProjectTier = 'feature' | 'selected' | 'index'

export type Project = {
  /** Two digits, "01" upward. The page refers to a project by this number
   *  everywhere: the work index, the dialog, the toolkit's cross-references. */
  num: string
  title: string
  type: string
  year: string
  description: string
  /** What it is built with. The toolkit index is cross-referenced from
   *  these, so a tag is only listed when the project really uses it. */
  tags: string[]
  tier: ProjectTier
  /** Deployed and serving real traffic. Shown with a square mark and the
   *  word Live. */
  live?: boolean
  /** The word a project that is neither live nor plain code goes by, in
   *  its own site's wording (Punch: "Early access"). Shown where Live,
   *  Code or Private would be. */
  status?: string
  links: { label: string; url: string }[]
}

export const projects: Project[] = [
  {
    num: '01',
    title: 'AJ Motors',
    type: 'Car Rental Platform',
    year: '2025',
    description:
      'A rental platform built as two applications: a customer storefront and an admin dashboard. Multilingual, with a real-time booking flow and Firebase-backed inventory.',
    tags: ['React', 'Vite', 'Firebase', 'PWA', 'i18n'],
    tier: 'feature',
    live: true,
    links: [{ label: 'Visit Site', url: 'https://aj-motors.site/' }],
  },
  {
    num: '02',
    title: 'Baby Fashion',
    type: 'E-Commerce Platform',
    year: '2025',
    description:
      'A baby clothing store built as two applications: a customer storefront and an admin dashboard. Multilingual, with a cart and checkout flow, order tracking with estimated delivery, and Firebase-backed product, image, and inventory management.',
    tags: ['React', 'Vite', 'Firebase', 'Three.js', 'i18n'],
    tier: 'feature',
    live: true,
    links: [{ label: 'Visit Site', url: 'https://baby-fashion.site/' }],
  },
  {
    num: '03',
    title: 'Punch',
    type: 'Time Clock Platform',
    year: '2026',
    description:
      'A time clock for businesses in Israel, built as two Flutter apps: Punch, where workers clock in from their phones with a location check and see what each shift is worth, and Workforce, the manager’s live board of who is on shift. Overtime, rest days and holidays are worked out for the end of the month, in Hebrew, Arabic and English. In early access, built with Monther Ibrahem.',
    tags: ['Flutter', 'Dart', 'Supabase', 'Firebase', 'React'],
    tier: 'selected',
    status: 'Early access',
    links: [{ label: 'Visit Site', url: 'https://punch-website-self.vercel.app/' }],
  },
  {
    num: '04',
    title: 'Daily Habits Tracker',
    type: 'Full-Stack PWA',
    year: '2024',
    description:
      'Habit tracking with yearly and monthly calendar grids, streak analytics, and offline-first sync. Installable on mobile and desktop.',
    tags: ['React', 'Vite', 'Firebase', 'PWA'],
    tier: 'selected',
    links: [{ label: 'Source', url: 'https://github.com/khaleel-azaizy/Daily-Habit-Tracker' }],
  },
  {
    num: '05',
    title: 'Travel Diary',
    type: 'Social Platform',
    year: '2024',
    description:
      'A travelers’ social network with interactive maps, geotagged photo galleries, and a SQL-backed Express API.',
    tags: ['Angular', 'Express', 'SQL', 'Leaflet.js'],
    tier: 'selected',
    links: [
      { label: 'Frontend', url: 'https://github.com/khaleel-azaizy/webDevelopment_Travel-Diary' },
      { label: 'Backend', url: 'https://github.com/khaleel-azaizy/webDevelopment_Travel-Diary-server' },
    ],
  },
  {
    num: '06',
    title: 'Income Classifier',
    type: 'Neural Network',
    year: '2024',
    description:
      'A PyTorch ANN reaching 85% accuracy on income-bracket prediction from US Census data. Includes feature engineering and training notebook.',
    tags: ['Python', 'PyTorch', 'Pandas', 'Scikit-learn'],
    tier: 'selected',
    links: [{ label: 'Notebook', url: 'https://colab.research.google.com/drive/1iGGvt2jLmkD2pvvzmB9UGclbOle-PbnY' }],
  },
  {
    num: '07',
    title: 'Vitals Simulator',
    type: 'Healthcare IoT',
    year: '2024',
    description:
      'Simulated patient vitals streamed in real time with anomaly detection, visualizations, and threshold-based alerting.',
    tags: ['Python', 'Matplotlib', 'IoT'],
    tier: 'index',
    links: [{ label: 'Notebook', url: 'https://colab.research.google.com/drive/1ysOhiV-WObB7A5XS57omxPijnWvrYH1n' }],
  },
  {
    num: '08',
    title: 'TCP/UDP File Transfer',
    type: 'Network Programming',
    year: '2023',
    description:
      'Java client–server file transfer over both TCP and UDP with throughput and reliability comparisons.',
    tags: ['Java', 'TCP', 'UDP', 'Networking'],
    tier: 'index',
    links: [],
  },
  {
    num: '09',
    title: 'ML Lab',
    type: 'Academic Research',
    year: '2024',
    description:
      'A working notebook of supervised and unsupervised algorithms, from regression and clustering to dimensionality reduction, built up across coursework.',
    tags: ['Python', 'Scikit-learn', 'NumPy', 'Jupyter'],
    tier: 'index',
    links: [],
  },
  {
    num: '10',
    title: 'NLP Final Project',
    type: 'Language Models',
    year: '2025',
    description:
      'Text classification and sentiment analysis built on transformer architectures. Evaluation pipeline included.',
    tags: ['Python', 'Transformers', 'PyTorch', 'NLP'],
    tier: 'index',
    links: [],
  },
]

/** The sections of the toolkit index, in the order they are set. "Also" is
 *  what he has worked with but does not lead with. */
export const toolSections = ['Interface', 'Engine', 'Process', 'Also'] as const
export type ToolSection = (typeof toolSections)[number]

export type Skill = { name: string; section: ToolSection }

/** The toolkit. Within a section the order is the order of reach, not the
 *  alphabet. This is only the list of names: which projects use a tool is
 *  never written here, it is read from the projects' own tags. */
export const skills: Skill[] = [
  { name: 'React',       section: 'Interface' },
  { name: 'TypeScript',  section: 'Interface' },
  { name: 'JavaScript',  section: 'Interface' },
  { name: 'Angular',     section: 'Interface' },
  { name: 'Flutter',     section: 'Interface' },
  { name: 'Dart',        section: 'Interface' },
  { name: 'HTML5',       section: 'Interface' },
  { name: 'CSS3',        section: 'Interface' },
  { name: 'Node.js',     section: 'Engine' },
  { name: 'Express.js',  section: 'Engine' },
  { name: 'Python',      section: 'Engine' },
  { name: 'Firebase',    section: 'Engine' },
  { name: 'Supabase',    section: 'Engine' },
  { name: 'MySQL',       section: 'Engine' },
  { name: 'MongoDB',     section: 'Engine' },
  { name: 'Git',         section: 'Process' },
  { name: 'GitHub',      section: 'Process' },
  { name: 'Docker',      section: 'Process' },
  { name: 'Figma',       section: 'Process' },
  { name: 'VS Code',     section: 'Process' },
  { name: 'Terminal',    section: 'Process' },
  { name: 'Java',        section: 'Also' },
  { name: 'NPM',         section: 'Also' },
  { name: 'Bootstrap',   section: 'Also' },
  { name: 'PHP',         section: 'Also' },
]

/** The skills this very site is built with: reference "00" in the toolkit
 *  index. Hand-written, and each entry can be checked in the repository.
 *  Add a name only when the same is true of it.
 *
 *    React, TypeScript   package.json; every component is a .tsx file
 *    HTML5, CSS3         index.html; plain stylesheets in src/styles
 *    JavaScript          the page loader, inline in index.html
 *    Node.js, NPM        the Vite and tsc toolchain; package-lock.json
 *    Firebase            firebase.json (hosting), src/firebase.ts (analytics)
 *    Git, GitHub         this repository and its origin remote              */
export const siteTools: string[] = [
  'React',
  'TypeScript',
  'JavaScript',
  'HTML5',
  'CSS3',
  'Node.js',
  'Firebase',
  'Git',
  'GitHub',
  'NPM',
]

export const education = [
  {
    degree: 'B.Sc. Software Engineering',
    school: 'Kinneret Academic College',
    period: '2021–2025',
    notes: 'Full-stack development, data analytics, machine learning, NLP, and networks.',
  },
]

export const profile = {
  name: 'Khaleel Azaizy',
  role: 'Software Engineer',
  location: 'Israel',
  email: 'khaleelazaizy@gmail.com',
  phone: '054-658-5424',
  github: 'https://github.com/khaleel-azaizy',
  linkedIn: 'https://linkedin.com/in/khaleel-azaizy',
  pitch:
    'I build full-stack products with a strong foundation in data and AI: clean architecture, fast interfaces, and ideas that actually ship.',
  available: true,
  /** Optional hero photo, e.g. '/images/portrait.webp'. It is shown in
   *  black and white; leave null to use the ink sketch instead. */
  portrait: null as string | null,
}
