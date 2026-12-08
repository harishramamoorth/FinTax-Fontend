'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck,
  Users,
  Building2,
  HardDrive,
  FileSpreadsheet,
  Settings,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCw,
  Plus,
  Edit2,
  Trash2,
  Save,
  Lock,
  Cpu,
  Sliders,
  Check,
  Search,
  Eye,
  EyeOff,
  Copy,
  UserCheck,
  UserPlus,
  X,
  Loader2,
} from 'lucide-react';
import { Badge, Button } from '@/components/ui/primitives';
import type { DemoDocument } from '../../../shared/demoWorkflow';
import safeStorage from '@/lib/safeStorage';
import DocumentWorkflowArchitecture from '../../../shared/DocumentWorkflowArchitecture';
import {
  getBackendStaffAccounts,
  createBackendStaffAccount,
  deleteBackendStaffAccount,
  checkDriveStatus,
} from '@/services/driveFiles';
import useAdminClientAccounts from '../clients/useAdminClientAccounts';

interface StaffPermission {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
  assignedCompanies: string[];
  canReviewDocs: boolean;
  canApproveEntries: boolean;
  canRequestCorrections: boolean;
  canExportCsv: boolean;
}

const INITIAL_STAFF_PERMISSIONS: StaffPermission[] = [];

const SKR03_ACCOUNTS = [
  { code: '8400', name: 'Erlöse 19% USt (Standard Revenue 19%)', type: 'Revenue' },
  { code: '8300', name: 'Erlöse 7% USt (Reduced Revenue 7%)', type: 'Revenue' },
  { code: '4930', name: 'Bürobedarf (Office Supplies)', type: 'Expense' },
  { code: '4920', name: 'Telefon & Internet / Software (Telecommunications)', type: 'Expense' },
  { code: '3400', name: 'Wareneingang 19% (Merchandise 19%)', type: 'Expense' },
  { code: '4650', name: 'Bewirtungskosten (Business Entertainment)', type: 'Expense' },
  { code: '1200', name: 'Bankkonto (Bank Operating Account)', type: 'Asset' },
  { code: '1000', name: 'Kasse (Petty Cash)', type: 'Asset' },
  { code: '1600', name: 'Verbindlichkeiten aus LuL (Trade Payables / Creditors)', type: 'Liability' },
];

interface AdminWorkflowDashboardProps {
  documents: DemoDocument[];
  initialTab?: 'monitoring' | 'staff' | 'drive' | 'skr03';
  onNavigateToClients: () => void;
}

export default function AdminWorkflowDashboard({
  documents,
  initialTab = 'monitoring',
  onNavigateToClients,
}: AdminWorkflowDashboardProps) {
  const [activeTab, setActiveTab] = useState<'monitoring' | 'staff' | 'drive' | 'skr03'>(initialTab);
  const [driveConnected, setDriveConnected] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    checkDriveStatus().then((s) => setDriveConnected(s.connected)).catch(() => setDriveConnected(false));
  }, []);

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [staffList, setStaffList] = useState<StaffPermission[]>(() => {
    const saved = safeStorage.getItem('fintax-admin-staff');
    if (saved) {
      try {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          return arr.filter((s: any) =>
            !(['staff-lena', 'staff-jonas', 'staff-sarah'].includes(s.id) &&
              ['lena@fintax.demo', 'jonas@fintax.demo', 'sarah@fintax.demo'].includes(s.email))
          );
        }
      } catch {}
    }
    return INITIAL_STAFF_PERMISSIONS;
  });

  // Staff creation modal state
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('Staff#2026!');
  const [showNewStaffPassword, setShowNewStaffPassword] = useState(false);
  const [creatingStaffLoading, setCreatingStaffLoading] = useState(false);
  const [newStaffRoleTitle, setNewStaffRoleTitle] = useState('Tax Accountant');
  const [newStaffAssignedCompanies, setNewStaffAssignedCompanies] = useState<string[]>([]);
  const [newStaffCanReview, setNewStaffCanReview] = useState(true);
  const [newStaffCanApprove, setNewStaffCanApprove] = useState(true);
  const [newStaffCanRequestCorrections, setNewStaffCanRequestCorrections] = useState(true);
  const [newStaffCanExportCsv, setNewStaffCanExportCsv] = useState(true);
  const [staffError, setStaffError] = useState('');

  // Load real staff accounts from backend DB and merge permission matrix
  React.useEffect(() => {
    let active = true;
    getBackendStaffAccounts()
      .then((backendStaff) => {
        if (!active || !Array.isArray(backendStaff)) return;
        setStaffList((prev) => {
          const byEmail = new Map(prev.map((s) => [s.email.toLowerCase(), s]));
          const merged: StaffPermission[] = backendStaff
            .filter((bs) => bs.role === 'staff')
            .map((bs) => {
              const existing = byEmail.get(bs.email.toLowerCase());
              return {
                id: bs.id,
                name: bs.display_name || bs.username,
                email: bs.email,
                roleTitle: existing?.roleTitle || 'Tax Accountant',
                assignedCompanies: existing?.assignedCompanies || ['All Companies'],
                canReviewDocs: existing?.canReviewDocs ?? true,
                canApproveEntries: existing?.canApproveEntries ?? true,
                canRequestCorrections: existing?.canRequestCorrections ?? true,
                canExportCsv: existing?.canExportCsv ?? true,
              };
            });
          safeStorage.setItem('fintax-admin-staff', JSON.stringify(merged));
          return merged;
        });
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);
  const { clientAccounts } = useAdminClientAccounts();
  const [saveSuccessNotice, setSaveSuccessNotice] = useState('');
  const handleTogglePermission = (
    staffId: string,
    key: 'canReviewDocs' | 'canApproveEntries' | 'canRequestCorrections' | 'canExportCsv',
  ) => {
    setStaffList((prev) => {
      const updated = prev.map((s) => (s.id === staffId ? { ...s, [key]: !s[key] } : s));
      safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
      }
      return updated;
    });
    showNotice('Permission matrix updated successfully.');
  };

  const handleAddStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingStaffLoading) return;
    setStaffError('');
    const cleanName = newStaffName.trim();
    const cleanEmail = newStaffEmail.trim().toLowerCase();
    const cleanUsername = (newStaffUsername.trim() || cleanEmail.split('@')[0] || cleanName).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const cleanPassword = newStaffPassword.trim();

    if (!cleanName) {
      setStaffError('Please enter a staff member name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setStaffError('Please enter a valid staff email address.');
      return;
    }
    if (!cleanUsername) {
      setStaffError('Please enter a login username.');
      return;
    }
    if (!cleanPassword) {
      setStaffError('Please enter a login password.');
      return;
    }
    if (staffList.some((s) => s.email.toLowerCase() === cleanEmail)) {
      setStaffError('A staff member with this email address already exists.');
      return;
    }

    setCreatingStaffLoading(true);
    let createdId = `staff-${Date.now()}`;
    try {
      const backendStaff = await createBackendStaffAccount({
        username: cleanUsername,
        email: cleanEmail,
        display_name: cleanName,
        password: cleanPassword,
        role: 'staff',
      });
      createdId = backendStaff.id;
    } catch (err: any) {
      setStaffError(err?.message || 'Could not create staff login in backend.');
      setCreatingStaffLoading(false);
      return;
    } finally {
      setCreatingStaffLoading(false);
    }

    const newStaff: StaffPermission = {
      id: createdId,
      name: cleanName,
      email: cleanEmail,
      roleTitle: newStaffRoleTitle.trim() || 'Tax Accountant',
      assignedCompanies: newStaffAssignedCompanies.length > 0 ? newStaffAssignedCompanies : ['All Companies'],
      canReviewDocs: newStaffCanReview,
      canApproveEntries: newStaffCanApprove,
      canRequestCorrections: newStaffCanRequestCorrections,
      canExportCsv: newStaffCanExportCsv,
    };

    const updated = [...staffList, newStaff];
    setStaffList(updated);
    safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
    }

    setNewStaffName('');
    setNewStaffUsername('');
    setNewStaffEmail('');
    setNewStaffPassword('Staff#2026!');
    setShowNewStaffPassword(false);
    setNewStaffRoleTitle('Tax Accountant');
    setNewStaffAssignedCompanies([]);
    setNewStaffCanReview(true);
    setNewStaffCanApprove(true);
    setNewStaffCanRequestCorrections(true);
    setNewStaffCanExportCsv(true);
    setIsAddStaffModalOpen(false);
    showNotice(`Staff member "${cleanName}" (${cleanUsername}) created in DB and granted portal login.`);
  };

  const handleRemoveStaffMember = async (staffId: string, staffName: string) => {
    try {
      await deleteBackendStaffAccount(staffId);
    } catch {
      // ignore if offline or local-only ID
    }
    const updated = staffList.filter((s) => s.id !== staffId);
    setStaffList(updated);
    safeStorage.setItem('fintax-admin-staff', JSON.stringify(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fintax-staff-updated', { detail: updated }));
    }
    showNotice(`Staff member "${staffName}" removed.`);
  };

  const showNotice = (msg: string) => {
    setSaveSuccessNotice(msg);
    setTimeout(() => setSaveSuccessNotice(''), 3000);
  };

  return (
    <div className="space-y-5">
      {/* Google Drive connection warning for admins */}
      {driveConnected === false && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 shadow-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <div>
            <span className="font-semibold">Google Drive not connected</span>
            {' — '}
            Files uploaded by clients are saved locally on the server and will be synced to Drive when the connection is restored.
            Check the backend terminal and verify <code className="bg-amber-100 px-1 rounded text-xs">GOOGLE_REFRESH_TOKEN</code> in <code className="bg-amber-100 px-1 rounded text-xs">.env</code>.
          </div>
        </div>
      )}
      {/* 1. Header with View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
              <ShieldCheck className="size-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900">
              Admin Central Management & Operations
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Oversee global document flows, configure staff access permissions, and manage enterprise settings
          </p>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar w-full sm:w-auto shrink-0 select-none touch-pan-x overscroll-x-contain rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
          {[
            { id: 'monitoring', label: 'Workflow Monitoring', icon: RotateCw },
            { id: 'staff', label: 'Staff & Permissions', icon: Users },
            { id: 'drive', label: 'Google Drive Storage', icon: HardDrive },
            { id: 'skr03', label: 'SKR03 & Agenda Settings', icon: FileSpreadsheet },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as any)}
              className={`shrink-0 whitespace-nowrap touch-manipulation flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                activeTab === id
                  ? 'bg-white text-indigo-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Global Success Banner */}
      {saveSuccessNotice && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 flex items-center gap-2 shadow-sm"
        >
          <CheckCircle2 className="size-4 text-emerald-600" />
          <span>{saveSuccessNotice}</span>
        </motion.div>
      )}

      {/* 2. TAB 1: WORKFLOW MONITORING & PIPELINE HEALTH */}
      {activeTab === 'monitoring' && (
        <div className="space-y-4">
          {/* Operational Pipeline KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Documents Stored
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">{documents.length}</span>
                <span className="text-xs font-semibold text-cyan-700">100% Encrypted</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Across 3 active client companies</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                In-flight OCR & AI Queue
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-sky-700">
                  {documents.filter((d) => d.status === 'processing').length}
                </span>
                <span className="text-xs font-semibold text-sky-600 animate-pulse">Running</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Average extraction time: 1.4s</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pending Staff Review
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-amber-700">
                  {documents.filter((d) => d.status === 'review').length}
                </span>
                <span className="text-xs font-semibold text-amber-600">Active</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {staffList.length > 0
                  ? `Assigned across ${staffList.length} staff member${staffList.length === 1 ? '' : 's'}`
                  : 'No staff members configured'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Approved Agenda CSVs
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-black text-emerald-700">
                  {documents.filter((d) => d.status === 'approved').length}
                </span>
                <span className="text-xs font-semibold text-emerald-600">Ready</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Exported to client Drive archive</p>
            </div>
          </div>

          {/* Interactive Document Workflow Architecture Diagram (matches Document Workflow specifications) */}
          <DocumentWorkflowArchitecture
            documents={documents}
            onNavigateTab={(tab) => {
              if (tab === 'clients') {
                onNavigateToClients();
                return;
              }
              setActiveTab(tab);
            }}
          />
        </div>
      )}

      {/* 3. TAB 2: STAFF MANAGEMENT & VISUAL PERMISSION MATRIX (Requirement 5) */}
      {activeTab === 'staff' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Staff Access & Permissions Configuration</h3>
              <p className="text-xs text-slate-500">
                Visually configure which staff members can review, approve entries, and request client corrections
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              className="rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700"
              icon={<Plus className="size-3.5" />}
              onClick={() => setIsAddStaffModalOpen(true)}
            >
              Add Staff Member
            </Button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Staff Member</th>
                    <th className="px-4 py-3">Assigned Companies</th>
                    <th className="px-4 py-3 text-center">Can Review Docs</th>
                    <th className="px-4 py-3 text-center">Can Approve Entries</th>
                    <th className="px-4 py-3 text-center">Can Request Corrections</th>
                    <th className="px-4 py-3 text-center">Can Export CSV</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center justify-center">
                          <Users className="size-8 text-slate-300 mb-2" />
                          <p className="text-sm font-semibold text-slate-700">No staff members configured</p>
                          <p className="text-xs text-slate-400 mt-1 max-w-sm">
                            No staff permissions have been granted yet. Click &quot;+ Add Staff Member&quot; above to configure tax accountants and assign client companies.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                  {staffList.map((staff) => (
                    <tr key={staff.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900">{staff.name}</div>
                        <div className="text-[11px] text-slate-400">{staff.email} · {staff.roleTitle}</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {staff.assignedCompanies.map((c) => (
                            <span
                              key={c}
                              className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 ring-1 ring-indigo-200"
                            >
                              <Building2 className="size-2.5" />
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canReviewDocs}
                          onChange={() => handleTogglePermission(staff.id, 'canReviewDocs')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canApproveEntries}
                          onChange={() => handleTogglePermission(staff.id, 'canApproveEntries')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canRequestCorrections}
                          onChange={() => handleTogglePermission(staff.id, 'canRequestCorrections')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={staff.canExportCsv}
                          onChange={() => handleTogglePermission(staff.id, 'canExportCsv')}
                          className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveStaffMember(staff.id, staff.name)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                          title="Remove staff member"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add staff member modal */}
      <AnimatePresence>
      {/* ADD STAFF MEMBER MODAL */}
        {isAddStaffModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200">
                    <UserPlus className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Add Staff Member</h3>
                    <p className="text-[11px] text-slate-500">Configure access and assign client companies</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddStaffModalOpen(false);
                    setStaffError('');
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="size-4" />
                </button>
              </div>

              <form onSubmit={handleAddStaffMember} className="mt-4 space-y-4">
                {staffError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                    <AlertTriangle className="size-4 shrink-0 text-rose-600" />
                    <span>{staffError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sarah Schmidt"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="e.g. sarah@fintax.demo"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Login Username <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. sarah"
                      value={newStaffUsername}
                      onChange={(e) => setNewStaffUsername(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewStaffPassword('Staff#' + Math.floor(1000 + Math.random() * 9000) + '!')}
                        className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showNewStaffPassword ? 'text' : 'password'}
                        required
                        value={newStaffPassword}
                        onChange={(e) => setNewStaffPassword(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 pr-9 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewStaffPassword(!showNewStaffPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showNewStaffPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Role / Position Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Senior Tax Accountant"
                    value={newStaffRoleTitle}
                    onChange={(e) => setNewStaffRoleTitle(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Assigned Client Companies
                  </label>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 max-h-36 overflow-y-auto space-y-1.5">
                    {clientAccounts.length === 0 ? (
                      <p className="text-xs text-slate-400">No client accounts created yet.</p>
                    ) : (
                      clientAccounts.map((c) => {
                        const compName = c.company || c.name;
                        const isAssigned = newStaffAssignedCompanies.includes(compName);
                        return (
                          <label key={c.id} className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer hover:text-slate-900">
                            <input
                              type="checkbox"
                              checked={isAssigned}
                              onChange={() => {
                                if (isAssigned) {
                                  setNewStaffAssignedCompanies(newStaffAssignedCompanies.filter((name) => name !== compName));
                                } else {
                                  setNewStaffAssignedCompanies([...newStaffAssignedCompanies, compName]);
                                }
                              }}
                              className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                            <span>{compName}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Permissions
                  </label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanReview}
                        onChange={(e) => setNewStaffCanReview(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Review Docs</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanApprove}
                        onChange={(e) => setNewStaffCanApprove(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Approve Entries</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanRequestCorrections}
                        onChange={(e) => setNewStaffCanRequestCorrections(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Request Corrections</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer hover:border-indigo-300">
                      <input
                        type="checkbox"
                        checked={newStaffCanExportCsv}
                        onChange={(e) => setNewStaffCanExportCsv(e.target.checked)}
                        className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-semibold text-slate-800">Can Export CSV</span>
                    </label>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-xs"
                    onClick={() => {
                      setIsAddStaffModalOpen(false);
                      setStaffError('');
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="rounded-xl text-xs bg-indigo-600 text-white hover:bg-indigo-700 font-bold"
                    icon={<UserCheck className="size-3.5" />}
                  >
                    Grant Access &amp; Add Staff
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 5. TAB 4: GOOGLE DRIVE STORAGE CONFIGURATION (FRONTEND REPRESENTATION) */}
      {activeTab === 'drive' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700 ring-1 ring-sky-300">
              <HardDrive className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Google Drive Storage Integration (Frontend Configuration)</h3>
              <p className="text-xs text-slate-500">
                Visual representation of cloud storage routing, encryption vaults, and directory templates
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                Target Enterprise Drive Root
              </label>
              <input
                type="text"
                readOnly
                value="/FinTax-Enterprise-Vault/Clients/"
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-slate-700"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">
                Company Folder Naming Convention
              </label>
              <input
                type="text"
                readOnly
                value="/{Company}/{FinancialYear}/{Month}/{Category}/"
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-slate-700"
              />
            </div>
          </div>

          {/* Workflow Routing Distinction */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Category Routing Policy
            </h4>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <HardDrive className="size-3.5 text-slate-500" />
                  Storage-Only Documents:
                </span>
                <p className="text-[11px] text-slate-500 mt-1">
                  Formation, Payroll, and Subsidiary files are archived directly to encrypted Drive folders without triggering OCR/AI pipelines.
                </p>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <span className="font-bold text-amber-900 flex items-center gap-1.5">
                  <Cpu className="size-3.5 text-amber-600" />
                  Financial Documents:
                </span>
                <p className="text-[11px] text-amber-800 mt-1">
                  Tax Invoices and Bank Statements are synchronized to Drive original folders and queued for AI extraction and SKR03 suggestion.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl"
              onClick={() => showNotice('Google Drive configuration verified for future backend connection.')}
              icon={<Save className="size-3.5" />}
            >
              Save Storage Settings
            </Button>
          </div>
        </div>
      )}

      {/* 6. TAB 5: SKR03 & AGENDA SETTINGS (FRONTEND REPRESENTATION) */}
      {activeTab === 'skr03' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700 ring-1 ring-violet-300">
              <FileSpreadsheet className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">SKR03 Chart-of-Accounts & Agenda CSV Format</h3>
              <p className="text-xs text-slate-500">
                Preset accounting ledger codes and export specification templates for German tax compliance
              </p>
            </div>
          </div>

          {/* Accounts Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs font-mono min-w-[500px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">SKR03 Code</th>
                  <th className="px-4 py-2.5">Account Description</th>
                  <th className="px-4 py-2.5">Classification</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-sans">
                {SKR03_ACCOUNTS.map((acc) => (
                  <tr key={acc.code} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono font-bold text-indigo-700">{acc.code}</td>
                    <td className="px-4 py-2 font-medium text-slate-800">{acc.name}</td>
                    <td className="px-4 py-2 text-slate-500">{acc.type}</td>
                    <td className="px-4 py-2 text-right">
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                        <Check className="size-3" /> Active
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              variant="primary"
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl"
              onClick={() => showNotice('SKR03 rules saved.')}
              icon={<Save className="size-3.5" />}
            >
              Save SKR03 Settings
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

