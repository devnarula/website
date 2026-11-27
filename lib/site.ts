/**
 * Site copy and data. Edit this file to update the home page; the components only lay it out.
 */

export const profile = {
  name: 'Dev Narula',
  tagline: 'A Computer Science Enthusiast',
  intro: [
    'I am a software engineer at Databricks with a passion for algorithmic puzzles. Currently, I am focusing on distributed systems and networking (and trying to contribute to open source whenever I can :P).',
    'When I am not working, you can find me travelling, listening to music or learning how to play an electric guitar.',
  ],
  email: 'd3narula@uwaterloo.ca',
};

export const links = [
  { label: 'GitHub', href: 'https://github.com/devnarula' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/dev-narula/' },
  { label: 'Email', href: `mailto:${profile.email}` },
];

export interface Experience {
  company: string;
  role: string;
  period: string;
  skills: string[];
  highlights?: string[];
}

export const experience: Experience[] = [
  {
    company: 'Databricks',
    role: 'Software Engineer',
    period: 'Present',
    skills: ['Rust', 'Envoy'],
    highlights: [
      'Developing a logger for envoy in Rust serving 10+ services across 2k+ customers.',
    ],
  },
  {
    company: 'Meta',
    role: 'Software Engineering Intern',
    period: 'Fall 2025',
    skills: ['C++', 'Recommendations'],
    highlights: [
      "Engineered probabilistic demotion algorithms in C++ for Facebook's multifeed recommendation system to adjust content ranking based on diversity metrics.",
      'Extended the late-stage ranking infrastructure to allow real-time model tuning for user recommendations.',
      'Performed A/B tests by introducing the new models to 65M+ facebook users',
    ],
  },
  {
    company: 'BitGo',
    role: 'Software Engineering Intern',
    period: 'Winter 2025',
    skills: ['Functional Programming', 'TypeScript', 'React'],
    highlights: [
      'Leveraged FP-TS to orchestrate off-exchange settlements with third-party venues ensuring referential transparency, composable validation, and safe side-effect handling.',
      'Engineered a dispute resolution engine for asset trading with external exchanges validating client deposits against internal ledgers, reducing transfer errors by 40%.',
      'Designed declarative business logic flows for net liability computation using functional composition and monadic chaining, reducing logic bugs in trade attribution.',
      'Implemented RESTful API endpoints in TypeScript to enable real-time asset settlement and trade timeline visualization, improving transaction transparency for 1.5k+ institutional clients.',
    ],
  },
  {
    company: 'Purolator',
    role: 'Software Engineering Intern',
    period: 'Summer 2024',
    skills: ['Java', 'AWS', 'PostgreSQL'],
    highlights: [
      'Implemented a thread-safe caching solution for a high-traffic Java microservice, supporting 100K+ concurrent requests, leading to a 30% reduction in latency.',
      'Developed and fine-tuned AWS Lambda functions in Java to process 0.5M+ requests to generate real time shipment updates.',
      'Designed a relational database schema in PostgreSQL to model shipment data, utilizing normalization techniques to minimize redundancy and improve query performance by 25%.',
    ],
  },
  {
    company: 'Royal Bank of Canada',
    role: 'Software Engineering Intern',
    period: 'Fall 2023',
    skills: ['Python', 'Docker', 'Kubernetes'],
    highlights: [
      'Built an ETL pipeline using clustering algorithms and BERT models, processing 1M+ time-series queries to detect trends in high-traffic topics, increasing trend detection accuracy by 25%.',
      'Developed an image processing pipeline using OpenCV to automate text extraction and real-time in-place translation, cutting processing time by 75% and streamlining workflows for international markets.',
      'Orchestrated automated containerization with Docker and Kubernetes, integrating Jenkins to streamline CI/CD pipelines, resulting in a 60% reduction in deployment times.',
    ],
  },
  {
    company: 'BTNX',
    role: 'Software Engineering Intern',
    period: 'Winter 2023',
    skills: ['C#', 'ASP.NET', 'Microsoft Blazor'],
  },
  {
    company: 'Cynorix',
    role: 'Software Engineering Intern',
    period: 'Summer 2022',
    skills: ['Ruby on Rails', 'React', 'GCP'],
  },
];

export interface Project {
  title: string;
  description: string;
  tags: string[];
  /** Omit for projects without a page yet; they are listed without a link. */
  href?: string;
}

export const projects: Project[] = [
  {
    title: 'Cipher Decryption Tool',
    description:
      'A tool for decrypting and encrypting text using classical ciphers like Caesar, Vigenère, Substitution, and Affine.',
    href: '/projects/cipher-tool',
    tags: ['Cryptography', 'C++', 'Algorithm'],
  },
  {
    title: 'Optimizing Cache Policies',
    description:
      'Research Project to model and try to optimize cache replacement policies with Gaussian Mixture Models (Expectation-Maximization) and Bayesian Inferrence.',
    tags: ['Microarchitecture', 'C++', 'Cache Policies'],
  },
  {
    title: 'Java 1.3 Compiler',
    description:
      'A compiler for Joos (a subset of Java 1.3) targeting i386, with an in-browser workspace: write code, compile it with joosc, then assemble, link and run it in a real 32-bit Linux VM from a terminal.',
    href: '/projects/java-compiler',
    tags: ['Java', 'joosc', 'Compiler'],
  },
  {
    title: 'Distributed File Storage',
    description:
      'Developed a file storage infrastructure with a compute (C++) and storage layer (oracle cloud) allowing data encryption, chunking, metadata indexing.',
    tags: ['Distributed Systems', 'Infrastructure', 'C++'],
  },
];

export interface Platform {
  name: string;
  url: string;
  solved: number;
  rating?: number;
  rank?: string;
}

export const platforms: Platform[] = [
  { name: 'LeetCode', url: 'https://leetcode.com/devnarula/', solved: 597 },
  {
    name: 'DMOJ',
    url: 'https://dmoj.ca/user/devnarula',
    solved: 243,
    rating: 1531,
    rank: 'Expert',
  },
  { name: 'CSES', url: 'https://cses.fi/user/26698', solved: 55 },
];

export const education = {
  school: 'University of Waterloo',
  degree: 'Bachelor of Computer Science',
  period: '2021 – 2026',
  note: 'GPA: 88.8%',
};

export const skills = [
  'C++',
  'Rust',
  'Python',
  'Java',
  'Envoy',
  'FP-TS',
  'Kubernetes',
  'AWS',
  'Docker',
];
