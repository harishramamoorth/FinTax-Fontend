import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownToLine, Banknote, ClipboardCheck, FileSearch,
  MessageSquareText, ShieldCheck, Upload, type LucideIcon,
} from 'lucide-react';

type Counts = {
  upload: number;
  extract: number;
  validate: number;
  review: number;
  export: number;
};

type Target = 'documents' | 'uploads' | 'review' | 'exports';

const STEPS: {
  number: number;
  title: string;
  detail: string;
  screen: Target;
  icon: LucideIcon;
  tag: (counts: Counts) => string;
}[] = [
  { number: 1, title: 'Client period & upload', detail: 'Sign in, choose company/year/month, then upload formation, payroll, other or financial documents.', screen: 'uploads', icon: Upload, tag: (counts) => `${counts.upload} client files` },
  { number: 2, title: 'Storage-only documents', detail: 'Target: formation, payroll and other documents go to Drive without conversion or accounting processing.', screen: 'documents', icon: FileSearch, tag: () => '3 storage-only areas' },
  { number: 3, title: 'Server + AI financial processing', detail: 'Target: sync invoices and bank statements, extract and validate entries, and match payments once.', screen: 'documents', icon: ShieldCheck, tag: (counts) => `${counts.validate} need attention` },
  { number: 4, title: 'Staff review & correction', detail: 'Compare originals and proposed entries; correct issues or request missing documents, then review again.', screen: 'review', icon: ClipboardCheck, tag: (counts) => `${counts.review} ready to review` },
  { number: 5, title: 'Approve, save & import', detail: 'Target: save an approved CSV to the client SKR03 Drive folder; staff imports it into Agenda.', screen: 'exports', icon: ArrowDownToLine, tag: (counts) => `${counts.export} export-ready` },
];

const cardStyle = 'rounded-3xl border border-white/90 bg-white/90 shadow-[0_18px_48px_-32px_rgba(40,70,140,.4)] backdrop-blur';
const WORKFLOW_GUARANTEES = 'Production acceptance: client-scoped access · retry-safe Drive sync and processing · matched invoice payments counted once.';
const WORKFLOW_DEMO_LIMITS = 'Current demo uses browser storage and local OCR; folder labels are metadata, not Google Drive folders. Company identity is fixed to the demo login. Drive/server sync, financial-only processing, payment matching, durable retry protection, client-specific SKR03 delivery, and real Agenda validation are not connected; exports are downloads only.';

function WorkflowScopeNote() {
  return <div className="space-y-2 border-t border-slate-100 px-4 py-3 sm:px-6">
    <p className="text-[10px] font-medium leading-4 text-slate-700">{WORKFLOW_GUARANTEES}</p>
    <p className="text-[10px] leading-4 text-slate-500">{WORKFLOW_DEMO_LIMITS}</p>
  </div>;
}

export function PulseHero({
  badge, description, reviewCount, onIntake, onReview,
}: {
  badge: string;
  description: string;
  reviewCount: number;
  onIntake: () => void;
  onReview: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const decorativeTiles: [LucideIcon, string, number, number][] = [
    [Upload, 'start-4 top-5 -rotate-12 sm:start-10 sm:top-8', 5, 0],
    [ClipboardCheck, 'end-4 top-8 rotate-12 sm:end-10 sm:top-10', 6, 0.8],
    [Banknote, 'start-6 bottom-28 rotate-6 max-sm:hidden sm:start-16', 7, 0.4],
    [MessageSquareText, 'end-6 bottom-24 -rotate-6 max-sm:hidden sm:end-16', 5.5, 1.2],
  ];

  return (
    <section aria-label="Admin workspace overview" className="relative overflow-hidden rounded-[1.75rem] border border-white/80 bg-white/60 px-4 pb-7 pt-8 text-center shadow-[0_30px_80px_-50px_rgba(40,70,140,.4)] backdrop-blur-xl sm:rounded-[2rem] sm:px-10 sm:pb-16 sm:pt-14">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 top-1/3 overflow-hidden">
        {['w-[150%]', 'w-[110%]', 'w-[72%]'].map((width, index) => (
          <span
            key={width}
            className={`absolute start-1/2 top-[40%] aspect-square -translate-x-1/2 rounded-full border border-blue-200/50 ${width}`}
            style={{ background: `radial-gradient(circle, rgba(59,130,246,${0.04 + index * 0.035}), rgba(255,255,255,0) 70%)` }}
          />
        ))}
      </div>
      {decorativeTiles.map(([Icon, position, duration, delay], index) => (
        <motion.span
          key={index}
          aria-hidden="true"
          className={`absolute hidden size-12 place-items-center rounded-2xl bg-gradient-to-br from-[#1d4ed8] to-[#3b82f6] text-white shadow-[0_18px_30px_-10px_rgba(37,99,235,.45)] sm:grid sm:size-14 lg:size-16 ${position}`}
          animate={reduceMotion ? undefined : { y: [0, -8, 0] }}
          transition={{ duration, repeat: Infinity, ease: 'easeInOut', delay }}
        >
          <Icon className="size-5 sm:size-6 lg:size-7" />
        </motion.span>
      ))}
      <div className="relative mx-auto max-w-3xl">
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white bg-white/85 px-3 py-1.5 text-[10px] text-slate-600 shadow-sm sm:text-xs">
          <ShieldCheck className="size-3.5 shrink-0 text-blue-600" />
          <span className="truncate">{badge}</span>
        </span>
        <h2 className="mx-auto mt-4 max-w-3xl text-[clamp(1.8rem,8vw,3rem)] font-light leading-[1.08] tracking-tight text-slate-800 sm:mt-5 sm:text-5xl lg:text-6xl">
          Client documents, from intake to <strong className="font-bold text-slate-950">validated export</strong>.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-[13px] leading-5 text-slate-600 sm:mt-4 sm:text-base sm:leading-6">{description}</p>
        <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:mt-7 sm:flex-row sm:gap-3">
          <motion.button type="button" onClick={onIntake} whileTap={reduceMotion ? undefined : { scale: 0.97 }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-slate-900 px-6 text-sm font-medium text-white shadow-[0_14px_30px_-12px_rgba(15,23,42,.5)] transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto sm:px-7">
            <Upload className="size-4" />Open document intake
          </motion.button>
          <motion.button type="button" onClick={onReview} whileTap={reduceMotion ? undefined : { scale: 0.97 }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white bg-white/90 px-6 text-sm font-medium text-slate-800 shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:w-auto sm:px-7">
            <ClipboardCheck className="size-4" />Review queue ({reviewCount})
          </motion.button>
        </div>
      </div>
    </section>
  );
}

function WorkflowCard({
  step, counts, onSelect, className = '', style, compact = false,
}: {
  step: typeof STEPS[number];
  counts: Counts;
  onSelect: () => void;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
}) {
  const Icon = step.icon;
  const reduceMotion = useReducedMotion();
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      aria-label={`Step ${step.number}: ${step.title}. ${step.tag(counts)}`}
      style={style}
      whileHover={reduceMotion ? undefined : { y: -3 }}
      whileTap={reduceMotion ? undefined : { scale: 0.985 }}
      className={`group flex min-w-0 flex-col rounded-2xl border border-white/90 bg-white/90 p-3.5 text-start shadow-[0_12px_32px_-24px_rgba(40,70,140,.42)] backdrop-blur transition-shadow hover:shadow-lg hover:shadow-blue-900/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:rounded-3xl sm:p-4 ${compact ? '!p-3 sm:!p-4' : ''} ${className}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className={`font-medium text-slate-500 ${compact ? 'text-[10px] sm:text-[11px]' : 'text-[10px] sm:text-[11px]'}`}>Step {step.number}</span>
        <span className={`grid shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white ${compact ? 'size-7 sm:size-8' : 'size-8'}`}>
          <Icon className="size-4" />
        </span>
      </span>
      <span className={`font-semibold text-slate-900 ${compact ? 'mt-1 text-[13px] leading-[17px] sm:text-sm sm:leading-5' : 'mt-1 text-[13px] leading-5 sm:text-sm'}`}>{step.title}</span>
      <span className={`text-slate-600 ${compact ? 'mt-0.5 line-clamp-2 text-[10px] leading-[14px] sm:line-clamp-3 sm:text-[11px] sm:leading-4' : 'mt-0.5 line-clamp-3 text-[11px] leading-4'}`}>{step.detail}</span>
      <span className={`mt-auto ${compact ? 'pt-2 sm:pt-2.5' : 'pt-2.5'}`}>
        <span className={`inline-flex max-w-full rounded-full bg-slate-900 font-medium text-white ${compact ? 'px-2 py-0.5 text-[9px] leading-3.5 sm:px-2.5 sm:py-1 sm:text-[10px] sm:leading-4' : 'px-2.5 py-1 text-[10px] leading-4'}`}>{step.tag(counts)}</span>
      </span>
    </motion.button>
  );
}

export function FlowDiagram({
  counts, onNavigate,
}: {
  counts: Counts;
  onNavigate: (screen: Target) => void;
}) {
  const reduceMotion = useReducedMotion();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const coordinate = (value: number, mirror = false) => Math.round((mirror ? 1000 - value : value) * width / 1000);
  const sidePath = (mirror: boolean, upper: boolean) => {
    const y = upper ? 82 : 338;
    const bendIn = upper ? 132 : 288;
    const bendOut = upper ? 162 : 258;
    return `M${coordinate(260, mirror)} ${y} H${coordinate(335, mirror)} Q${coordinate(382, mirror)} ${y} ${coordinate(382, mirror)} ${bendIn} V${bendOut} Q${coordinate(382, mirror)} 210 ${coordinate(430, mirror)} 210 H${coordinate(500)}`
  };
  const paths = [sidePath(false, true), sidePath(false, false), sidePath(true, true), sidePath(true, false), `M${coordinate(500)} 210 V410`];
  const wide = width >= 640;
  const steps = STEPS.slice(0, 4);
  const lastStep = STEPS[4];

  return (
    <div ref={container} className="min-w-0">
      {wide ? (
        <div className="relative h-[480px]">
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${Math.max(width, 1)} 480`} fill="none" aria-hidden="true">
            {paths.map((path, index) => (
              <motion.path
                key={path}
                d={path}
                stroke="#b9c7de"
                strokeWidth="1.5"
                strokeLinecap="round"
                initial={reduceMotion ? false : { pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay: index * 0.1 }}
              />
            ))}
            {!reduceMotion && paths.map((path, index) => (
              <circle key={`flow-${index}`} r="3" fill="#2563eb">
                <animateMotion dur="4s" begin={`${index * 0.4}s`} repeatCount="indefinite" path={path} />
              </circle>
            ))}
            <circle cx={coordinate(500)} cy="210" r="10" fill="#2563eb" opacity=".12" />
            <circle cx={coordinate(500)} cy="210" r="4.5" fill="#2563eb" />
          </svg>
          {steps.map((step, index) => {
            const upper = index % 2 === 0;
            const right = index >= 2;
            return (
              <WorkflowCard
                key={step.number}
                step={step}
                counts={counts}
                onSelect={() => onNavigate(step.screen)}
                className="absolute h-[164px] w-[28%] min-w-0"
                style={{ top: upper ? 18 : 268, [right ? 'right' : 'left']: 0 }}
              />
            );
          })}
          <motion.button
            type="button"
            onClick={() => onNavigate(lastStep.screen)}
            whileHover={reduceMotion ? undefined : { y: -2 }}
            whileTap={reduceMotion ? undefined : { scale: 0.98 }}
            className={`absolute left-1/2 top-[422px] flex max-w-[94%] -translate-x-1/2 items-center gap-2 rounded-full px-3 py-2 text-xs sm:px-4 ${cardStyle}`}
          >
            <span className="size-2.5 shrink-0 rounded-full bg-blue-600" />
            <span className="whitespace-nowrap font-semibold text-slate-900">Step 5 · {lastStep.title}</span>
            <span className="truncate rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-white">{lastStep.tag(counts)}</span>
          </motion.button>
        </div>
      ) : (
        <div className="relative h-[384px] px-1 pb-1 pt-2">
          <svg
            className="pointer-events-none absolute inset-0 size-full"
            viewBox={`0 0 ${Math.max(width, 1)} 384`}
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            {[
              `M${coordinate(430)} 66 H${coordinate(460)} Q${coordinate(500)} 66 ${coordinate(500)} 106 V136`,
              `M${coordinate(430)} 236 H${coordinate(460)} Q${coordinate(500)} 236 ${coordinate(500)} 196 V136`,
              `M${coordinate(500)} 136 V106 Q${coordinate(500)} 66 ${coordinate(540)} 66 H${coordinate(570)}`,
              `M${coordinate(500)} 136 V196 Q${coordinate(500)} 236 ${coordinate(540)} 236 H${coordinate(570)}`,
              `M${coordinate(500)} 136 V336`,
            ].map((path, index) => (
              <motion.path
                key={path}
                d={path}
                stroke="#b9c7de"
                strokeWidth="1.5"
                strokeLinecap="round"
                initial={reduceMotion ? false : { pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, delay: index * 0.08 }}
              />
            ))}
            {!reduceMotion && [
              `M${coordinate(430)} 66 H${coordinate(460)} Q${coordinate(500)} 66 ${coordinate(500)} 106 V136`,
              `M${coordinate(430)} 236 H${coordinate(460)} Q${coordinate(500)} 236 ${coordinate(500)} 196 V136`,
              `M${coordinate(500)} 136 V106 Q${coordinate(500)} 66 ${coordinate(540)} 66 H${coordinate(570)}`,
              `M${coordinate(500)} 136 V196 Q${coordinate(500)} 236 ${coordinate(540)} 236 H${coordinate(570)}`,
              `M${coordinate(500)} 136 V336`,
            ].map((path, index) => (
              <circle key={`mobile-flow-${index}`} r="3" fill="#2563eb">
                <animateMotion dur="4s" begin={`${index * 0.35}s`} repeatCount="indefinite" path={path} />
              </circle>
            ))}
            <circle cx={coordinate(500)} cy="136" r="8" fill="#2563eb" opacity=".12" />
            <circle cx={coordinate(500)} cy="136" r="3.5" fill="#2563eb" />
          </svg>
          {steps.map((step, index) => {
            const upper = index % 2 === 0;
            const right = index >= 2;
            return (
              <WorkflowCard
                key={step.number}
                step={step}
                counts={counts}
                onSelect={() => onNavigate(step.screen)}
                compact
                className={`absolute z-10 min-h-[132px] w-[42%] ${right ? 'right-1' : 'left-1'}`}
                style={{ top: upper ? 4 : 176 }}
              />
            );
          })}
          <motion.button
            type="button"
            onClick={() => onNavigate(lastStep.screen)}
            whileHover={reduceMotion ? undefined : { y: -2 }}
            whileTap={reduceMotion ? undefined : { scale: 0.98 }}
            className={`absolute left-1/2 top-[336px] z-10 flex min-h-10 max-w-[94%] -translate-x-1/2 items-center gap-2 rounded-full px-3 py-2 text-[11px] ${cardStyle}`}
          >
            <span className="size-2.5 shrink-0 rounded-full bg-blue-600" />
            <span className="whitespace-nowrap font-semibold text-slate-900">Step 5 · {lastStep.title}</span>
            <span className="truncate rounded-full bg-slate-900 px-2 py-0.5 text-[10px] text-white">{lastStep.tag(counts)}</span>
          </motion.button>
        </div>
      )}
      <WorkflowScopeNote />
    </div>
  );
}

const STAFF_STEPS: {
  number: number;
  title: string;
  detail: string;
  screen: Target;
  icon: LucideIcon;
  color: string;
  tag: (counts: Counts) => string;
}[] = [
  { number: 1, title: 'Client period & upload', detail: 'Select company, year and month; upload formation, payroll, other or financial documents.', screen: 'uploads', icon: Upload, color: '#84cc16', tag: (counts) => `${counts.upload} client files` },
  { number: 2, title: 'Storage-only documents', detail: 'Target: formation, payroll and other documents go to Drive without accounting processing.', screen: 'documents', icon: FileSearch, color: '#10b981', tag: () => '3 storage-only areas' },
  { number: 3, title: 'Server + AI financial processing', detail: 'Target: sync invoices and statements, extract and validate entries, and match payments once.', screen: 'documents', icon: ShieldCheck, color: '#06b6d4', tag: (counts) => `${counts.validate} need attention` },
  { number: 4, title: 'Staff review & correction', detail: 'Compare originals and proposed entries; correct issues or request missing documents, then review again.', screen: 'review', icon: ClipboardCheck, color: '#2563eb', tag: (counts) => `${counts.review} ready to review` },
  { number: 5, title: 'Approve, save & import', detail: 'Target: save an approved CSV to the client SKR03 Drive folder; staff imports it into Agenda.', screen: 'exports', icon: ArrowDownToLine, color: '#7c3aed', tag: (counts) => `${counts.export} export-ready` },
];

export function StaffWorkflow({
  counts, reviewCount, onNavigate,
}: {
  counts: Counts;
  reviewCount: number;
  onNavigate: (screen: Target) => void;
}) {
  const reduceMotion = useReducedMotion();
  const nextStep = counts.validate > 0 ? 2
    : counts.review > 0 ? 3
      : counts.extract > 0 ? 1
        : counts.export > 0 ? 4 : 0;

  return (
    <div className="min-w-0">
      <ol
        className="staff-workflow-steps relative isolate grid gap-2.5 p-3 sm:grid-cols-2 sm:gap-3 sm:p-5 xl:grid-cols-5 xl:gap-3"
        style={{ '--workflow-progress': `${(nextStep / (STAFF_STEPS.length - 1)) * 100}%` } as React.CSSProperties}
      >
        {STAFF_STEPS.map((step, index) => {
          const Icon = step.icon;
          const next = index === nextStep;
          return (
            <li key={step.number} aria-current={next ? 'step' : undefined} className="relative z-10 min-w-0">
              <motion.button
                type="button"
                aria-label={`Step ${step.number}: ${step.title}. ${step.tag(counts)}${next ? '. Next step' : ''}`}
                onClick={() => onNavigate(step.screen)}
                initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={reduceMotion ? undefined : { y: -4, scale: 1.015 }}
                whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 23, delay: index * 0.09 }}
                className={`grid min-h-[104px] w-full grid-cols-[36px_minmax(0,1fr)] grid-rows-[auto_1fr_auto] gap-x-2 gap-y-1 rounded-2xl border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 sm:min-h-[132px] sm:grid-cols-[44px_minmax(0,1fr)] sm:gap-x-3 sm:gap-y-2 sm:p-3.5 xl:flex xl:min-h-[224px] xl:flex-col xl:items-center xl:p-4 xl:text-center ${next ? 'border-cyan-500 bg-cyan-50/90 shadow-sm' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}
              >
                <span className="col-span-2 flex w-full items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Step {String(step.number).padStart(2, '0')}</span>
                  {next
                    ? <span className="rounded-full bg-cyan-700 px-2 py-0.5 text-[9px] font-semibold text-white">NEXT</span>
                    : <span className="text-[10px] font-medium text-slate-400"> {step.number} / {STAFF_STEPS.length}</span>}
                </span>
                <span className="relative col-start-1 row-start-2 grid size-9 place-items-center self-start rounded-full border-2 bg-white sm:size-11 xl:mt-3 xl:size-12 xl:self-auto" style={{ borderColor: `${step.color}70`, color: step.color }}>
                  {next && !reduceMotion && <motion.span aria-hidden="true" className="absolute inset-[-5px] rounded-full border border-cyan-500" animate={{ scale: [1, 1.35], opacity: [0.55, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }} />}
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="col-start-2 row-start-2 min-w-0 self-center xl:mt-3 xl:flex xl:flex-1 xl:flex-col xl:items-center">
                  <span className="block text-sm font-semibold leading-5 text-slate-900">{step.title}</span>
                  <span className="mt-0.5 line-clamp-1 block text-[10px] leading-4 text-slate-600 sm:mt-1 sm:line-clamp-2 sm:text-[11px]">{step.detail}</span>
                </span>
                <span className="col-start-2 row-start-3 inline-flex w-fit max-w-full items-center rounded-full px-2 py-1 text-[10px] font-semibold xl:mt-3" style={{ color: step.color, backgroundColor: `${step.color}14` }}>{step.tag(counts)}</span>
              </motion.button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-4 sm:flex-row sm:px-6">
        <motion.button type="button" onClick={() => onNavigate('uploads')} whileTap={reduceMotion ? undefined : { scale: 0.98 }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 sm:w-auto">
          <Upload className="size-4" />Open client inbox
        </motion.button>
        <motion.button type="button" onClick={() => onNavigate('review')} whileTap={reduceMotion ? undefined : { scale: 0.98 }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 sm:w-auto">
          <ClipboardCheck className="size-4" />Review queue ({reviewCount})
        </motion.button>
      </div>
      <WorkflowScopeNote />
    </div>
  );
}
