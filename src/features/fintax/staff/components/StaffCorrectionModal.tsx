'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  X,
  Send,
  MessageSquare,
  FileText,
  Building2,
  ShieldAlert,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument } from '../../shared/demoWorkflow';

interface StaffCorrectionModalProps {
  document: DemoDocument | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmitCorrection: (docId: string, issue: string, explanation: string, messageToClient: string) => void;
}

const COMMON_ISSUES = [
  'The VAT amount does not match the invoice information.',
  'Document is blurry, dark, or illegible.',
  'Mandatory supplier tax number / USt-IdNr is missing.',
  'Document date is outside the selected financial period.',
  'Invoice does not contain an itemized product/service breakdown.',
  'Bank statement missing opening or closing balance.',
  'Custom issue / other reason...',
];

export default function StaffCorrectionModal({
  document: doc,
  isOpen,
  onClose,
  onSubmitCorrection,
}: StaffCorrectionModalProps) {
  const [selectedIssue, setSelectedIssue] = useState(COMMON_ISSUES[0]);
  const [customIssue, setCustomIssue] = useState('');
  const [explanation, setExplanation] = useState('Our audit check discovered that net plus tax does not compute to the gross total.');
  const [messageToClient, setMessageToClient] = useState(
    'Please review the invoice details with your vendor and re-upload the corrected PDF with matching net, tax, and gross values.',
  );
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !doc) return null;

  const handleIssueSelect = (issue: string) => {
    setSelectedIssue(issue);
    if (issue.includes('VAT')) {
      setExplanation('Net amount plus tax amount does not equal the gross total.');
      setMessageToClient('Please upload the corrected document with matching gross and tax values.');
    } else if (issue.includes('blurry')) {
      setExplanation('The resolution or lighting of the uploaded photo/scan prevents accurate accounting extraction.');
      setMessageToClient('Please provide a clearer, flat, well-lit scan or original PDF invoice.');
    } else if (issue.includes('tax number')) {
      setExplanation('Under German tax law (§ 14 UStG), an invoice over €250 requires a valid Steuernummer or USt-IdNr.');
      setMessageToClient('Please request a compliant invoice from the supplier containing their tax number.');
    }
  };

  const handleSend = () => {
    setSubmitting(true);
    const issueFinal = selectedIssue.includes('Custom') ? customIssue : selectedIssue;
    setTimeout(() => {
      onSubmitCorrection(doc.id, issueFinal, explanation, messageToClient);
      setSubmitting(false);
      onClose();
    }, 400);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="relative flex flex-col w-full max-w-xl rounded-2xl border border-rose-200 bg-white shadow-2xl overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-rose-100 bg-rose-50/70 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
                <ShieldAlert className="size-5" />
              </span>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  Staff Review Action
                </span>
                <h3 className="text-sm font-bold text-slate-900 truncate max-w-sm">
                  Request Correction: {doc.name}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Form Body */}
          <div className="p-5 space-y-4 text-xs">
            {/* Document summary bar */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex justify-between items-center">
              <div>
                <span className="text-[10px] font-medium text-slate-400 uppercase">Document Name</span>
                <p className="font-bold text-slate-800">{doc.name}</p>
              </div>
              <Badge tone="warn">Status will become Action Required</Badge>
            </div>

            {/* Detected Issue Dropdown */}
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                Detected Issue
              </label>
              <select
                value={selectedIssue}
                onChange={(e) => handleIssueSelect(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              >
                {COMMON_ISSUES.map((issue) => (
                  <option key={issue} value={issue}>
                    {issue}
                  </option>
                ))}
              </select>
            </div>

            {selectedIssue.includes('Custom') && (
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                  Specify Custom Issue
                </label>
                <input
                  type="text"
                  value={customIssue}
                  onChange={(e) => setCustomIssue(e.target.value)}
                  placeholder="Describe the issue detected..."
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
                />
              </div>
            )}

            {/* Technical Explanation */}
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                Internal Audit Explanation (For Review Log)
              </label>
              <input
                type="text"
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-200 px-3 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              />
            </div>

            {/* Message to Client */}
            <div>
              <label className="block font-bold text-slate-700 uppercase tracking-wider text-[10px] mb-1">
                Message to Client (Visible in Client Dashboard)
              </label>
              <textarea
                rows={3}
                value={messageToClient}
                onChange={(e) => setMessageToClient(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
            <Button variant="outline" size="sm" onClick={onClose} className="rounded-xl">
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={submitting}
              onClick={handleSend}
              className="bg-rose-600 text-white hover:bg-rose-700 rounded-xl font-bold"
              icon={<Send className="size-3.5" />}
            >
              {submitting ? 'Sending Request...' : 'Send Correction Request'}
            </Button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

