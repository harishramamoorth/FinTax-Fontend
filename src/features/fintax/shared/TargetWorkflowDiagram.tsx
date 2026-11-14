import { motion, useReducedMotion } from 'framer-motion';

type WorkflowTarget = 'documents' | 'uploads' | 'review' | 'exports';

type WorkflowCounts = {
  upload: number;
  extract: number;
  validate: number;
  review: number;
  export: number;
};

function FlowNode({
  title, detail, onClick, status, tone = 'default',
}: {
  title: string;
  detail: string;
  onClick: () => void;
  status?: string;
  tone?: 'default' | 'financial' | 'success' | 'attention';
}) {
  const reduceMotion = useReducedMotion();
  const styles = {
    default: 'border-slate-200 bg-white hover:border-slate-300',
    financial: 'border-cyan-300 bg-cyan-50 hover:border-cyan-400',
    success: 'border-emerald-300 bg-emerald-50 hover:border-emerald-400',
    attention: 'border-amber-300 bg-amber-50 hover:border-amber-400',
  };

  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={reduceMotion ? undefined : { y: -2 }}
      whileTap={reduceMotion ? undefined : { scale: 0.99 }}
      className={`min-w-0 rounded-xl border p-3 text-center shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${styles[tone]}`}
    >
      <span className="block text-xs font-semibold leading-4 text-slate-900 sm:text-sm">{title}</span>
      <span className="mt-1 block text-[11px] leading-4 text-slate-600">{detail}</span>
      {status && <span className="mt-2 inline-flex max-w-full rounded-full bg-white/80 px-2 py-1 text-[10px] font-medium text-slate-700">{status}</span>}
    </motion.button>
  );
}

function FlowArrow({ label }: { label?: string }) {
  return (
    <div aria-hidden="true" className="flex min-h-7 items-center justify-center gap-2 text-xs font-medium text-slate-500">
      <span>↓</span>{label && <span>{label}</span>}
    </div>
  );
}

export default function TargetWorkflowDiagram({
  counts, onNavigate,
}: {
  counts: WorkflowCounts;
  onNavigate: (screen: WorkflowTarget) => void;
}) {
  return (
    <div className="space-y-3 p-1 sm:space-y-4 sm:p-2">
      <section aria-labelledby="target-admin-lane" className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
        <h3 id="target-admin-lane" className="text-center text-xs font-bold tracking-wide text-slate-700">ADMIN PANEL</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <FlowNode
            title="Create clients and staff"
            detail="Assign client access and permissions"
            onClick={() => onNavigate('documents')}
          />
          <FlowNode
            title="Configure Google Drive + AI"
            detail="Set SKR03 accounts and Agenda export mapping"
            onClick={() => onNavigate('documents')}
            status="Target setup · not connected"
          />
        </div>
      </section>

      <FlowArrow label="Setup" />

      <section aria-labelledby="target-client-lane" className="rounded-2xl border border-cyan-100 bg-cyan-50/50 p-3 sm:p-4">
        <h3 id="target-client-lane" className="text-center text-xs font-bold tracking-wide text-cyan-900">CLIENT PANEL</h3>
        <div className="mx-auto mt-3 max-w-xl">
          <FlowNode
            title="Sign in · select company, year and month"
            detail="Choose a reporting period and upload to the right document area."
            onClick={() => onNavigate('uploads')}
            status={`${counts.upload} client files`}
          />
        </div>
        <FlowArrow label="Choose document area" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <FlowNode title="Formation documents" detail="Company setup and registration" onClick={() => onNavigate('uploads')} />
          <FlowNode title="Payroll" detail="Payslips and timesheets" onClick={() => onNavigate('uploads')} />
          <FlowNode title="Subsidiaries / other documents" detail="Authority letters, leases and correspondence" onClick={() => onNavigate('uploads')} />
          <FlowNode title="Financial documents" detail="Tax invoices and bank statements" onClick={() => onNavigate('uploads')} tone="financial" />
        </div>
      </section>

      <FlowArrow label="Route by document type" />

      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <section aria-labelledby="target-storage-lane" className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3 sm:p-4">
          <h3 id="target-storage-lane" className="text-center text-xs font-bold tracking-wide text-blue-900">GOOGLE DRIVE · STORAGE-ONLY</h3>
          <p className="mt-1 text-center text-[11px] text-slate-600">Formation, payroll and other documents</p>
          <FlowArrow />
          <FlowNode
            title="Store originals only"
            detail="No conversion or accounting processing"
            onClick={() => onNavigate('documents')}
            status="Target integration · not connected"
          />
        </section>

        <section aria-labelledby="target-financial-lane" className="rounded-2xl border border-sky-100 bg-sky-50/50 p-3 sm:p-4">
          <h3 id="target-financial-lane" className="text-center text-xs font-bold tracking-wide text-sky-900">GOOGLE DRIVE · FINANCIAL ORIGINALS</h3>
          <p className="mt-1 text-center text-[11px] text-slate-600">Client / Company / Year / Month</p>
          <div className="mt-3 space-y-1">
            <FlowArrow label="Sync to server and queue processing" />
            <FlowNode
              title="Server + AI extraction"
              detail="Extract invoice data and bank transactions; propose SKR03 entries."
              onClick={() => onNavigate('documents')}
              status={`${counts.extract} processing · target integration not connected`}
            />
            <FlowArrow label="Validate amounts, dates and duplicates" />
            <FlowNode
              title="Match payments to invoices"
              detail="Avoid double-counting income or expenses."
              onClick={() => onNavigate('documents')}
              status={`${counts.validate} need attention`}
            />
          </div>
        </section>
      </div>

      <FlowArrow label="Review originals and proposed entries" />

      <section aria-labelledby="target-staff-lane" className="rounded-2xl border border-violet-100 bg-violet-50/50 p-3 sm:p-4">
        <h3 id="target-staff-lane" className="text-center text-xs font-bold tracking-wide text-violet-900">STAFF PANEL</h3>
        <div className="mx-auto mt-3 max-w-2xl">
          <FlowNode
            title="Review originals + proposed entries"
            detail="Compare source documents, accounting values and warnings."
            onClick={() => onNavigate('review')}
            status={`${counts.review} ready to review`}
          />
        </div>
        <div className="mx-auto mt-2 grid max-w-2xl gap-2 sm:grid-cols-2">
          <FlowNode
            title="Ready to approve?"
            detail="Resolve blocking errors before approval."
            onClick={() => onNavigate('review')}
            tone="financial"
          />
          <FlowNode
            title="No · correct or request documents"
            detail="Resolve issues, then return to staff review."
            onClick={() => onNavigate('review')}
            tone="attention"
          />
        </div>
        <FlowArrow label="Yes · approve accounting entries" />
      </section>

      <FlowArrow label="Generate Agenda-compatible CSV using configured SKR03 accounts" />

      <section aria-labelledby="target-export-lane" className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3 sm:p-4">
        <h3 id="target-export-lane" className="text-center text-xs font-bold tracking-wide text-emerald-900">APPROVED EXPORT</h3>
        <div className="mx-auto mt-3 max-w-2xl space-y-2">
          <FlowNode
            title="Save back to Google Drive · client SKR03 folder"
            detail="Client / Company / Year / SKR03 · versioned approved CSV"
            onClick={() => onNavigate('exports')}
            status="Target integration · not connected"
            tone="success"
          />
          <FlowArrow />
          <FlowNode
            title="Staff downloads and imports into Agenda"
            detail="Client can view the approved export if permitted; validate against the actual Agenda configuration."
            onClick={() => onNavigate('exports')}
            status={`${counts.export} export-ready`}
            tone="success"
          />
        </div>
      </section>
    </div>
  );
}
