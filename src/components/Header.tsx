/**
 * AIM VAULT — Header Component
 * Strict Top Bar Contract:
 * [Brand wordmark] — [Nav links] — [Primary Actions]
 */

import React from 'react';
import {
  ShieldCheck,
  Music2,
  FileCheck2,
  Lock,
  Layers,
  ScrollText,
  Activity,
  PlusCircle,
  PlayCircle,
  Network,
  DollarSign,
  Terminal,
  UserCheck,
  Building2,
  PackageCheck,
  Server,
  BookOpen,
  Upload,
  TrendingUp,
  Code2,
  Cloud,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { VaultStats, WorkspaceMode } from '../types/aim';

export type NavView =
  | 'catalogue'
  | 'song_detail'
  | 'audio_lab'
  | 'evidence_vault'
  | 'rights_registry'
  | 'certificates'
  | 'audit_trail'
  | 'money_ledger'
  | 'providers';

interface HeaderProps {
  currentView: NavView;
  onNavigate: (view: NavView) => void;
  onOpenIngest: () => void;
  onOpenTests: () => void;
  onOpenGraph: () => void;
  onOpenApi: () => void;
  onOpenReleaseCheck: () => void;
  onOpenBatchImport: () => void;
  onOpenSecurityAudit: () => void;
  onOpenDocs: () => void;
  onOpenValuation: () => void;
  onOpenDevDocs: () => void;
  onOpenCloudSync: () => void;
  firebaseUser: User | null;
  workspaceMode: WorkspaceMode;
  onToggleWorkspaceMode: (mode: WorkspaceMode) => void;
  stats: VaultStats;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  onOpenIngest,
  onOpenTests,
  onOpenGraph,
  onOpenApi,
  onOpenReleaseCheck,
  onOpenBatchImport,
  onOpenSecurityAudit,
  onOpenDocs,
  onOpenValuation,
  onOpenDevDocs,
  onOpenCloudSync,
  firebaseUser,
  workspaceMode,
  onToggleWorkspaceMode,
  stats,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-[#090d16]/95 backdrop-blur-md border-b border-slate-800/80 px-6 py-2.5">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        {/* Zone 1: Single text element wordmark + Workspace Switcher */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('catalogue')}
            className="flex items-center gap-2 text-left group"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500/20 transition-colors">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-black text-base md:text-lg tracking-wider text-slate-100 uppercase flex items-center gap-2">
                AIM VAULT
                <span className="text-[10px] font-mono tracking-widest text-emerald-400 bg-emerald-950/60 border border-emerald-700/50 px-1.5 py-0.2 rounded hidden sm:inline-block">
                  EVIDENCE CORE
                </span>
              </div>
            </div>
          </button>

          {/* Workspace Switcher */}
          <div className="hidden xl:flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-md text-[11px] font-mono">
            <button
              onClick={() => onToggleWorkspaceMode('label_workspace')}
              className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
                workspaceMode === 'label_workspace'
                  ? 'bg-slate-800 text-slate-100 font-semibold shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3 h-3 text-sky-400" />
              Label Mode
            </button>
            <button
              onClick={() => onToggleWorkspaceMode('artist_workspace')}
              className={`px-2 py-0.5 rounded flex items-center gap-1 transition-colors ${
                workspaceMode === 'artist_workspace'
                  ? 'bg-slate-800 text-slate-100 font-semibold shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserCheck className="w-3 h-3 text-emerald-400" />
              Artist View
            </button>
          </div>
        </div>

        {/* Zone 2: Clean text navigation links */}
        <nav className="hidden lg:flex items-center gap-1 xl:gap-1.5">
          <button
            onClick={() => onNavigate('catalogue')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'catalogue' || currentView === 'song_detail'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            Catalogue
          </button>

          <button
            onClick={() => onNavigate('audio_lab')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'audio_lab'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Audio Lab
          </button>

          <button
            onClick={() => onNavigate('evidence_vault')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'evidence_vault'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Evidence
          </button>

          <button
            onClick={() => onNavigate('certificates')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'certificates'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            Certs
          </button>

          <button
            onClick={() => onNavigate('rights_registry')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'rights_registry'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Splits
          </button>

          <button
            onClick={() => onNavigate('money_ledger')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'money_ledger'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Royalties
          </button>

          <button
            onClick={() => onNavigate('providers')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'providers'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Providers
          </button>

          <button
            onClick={() => onNavigate('audit_trail')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              currentView === 'audit_trail'
                ? 'bg-slate-800 text-slate-100 shadow-inner'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            Audit
          </button>
        </nav>

        {/* Zone 3: Primary Actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenGraph}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Open Relational Evidence Graph Explorer"
          >
            <Network className="w-3.5 h-3.5 text-sky-400" />
            Graph
          </button>

          <button
            onClick={onOpenValuation}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-950/60 border border-emerald-800 rounded-md hover:bg-emerald-900/60 transition-colors whitespace-nowrap"
            title="Open Catalogue Valuation & NPV Audit Station (AUD)"
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Valuation (AUD)</span>
            <span className="sm:hidden">AUD</span>
          </button>

          <button
            onClick={onOpenReleaseCheck}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Inspect Release Readiness & DDEX Delivery Manifest"
          >
            <PackageCheck className="w-3.5 h-3.5 text-emerald-400" />
            Release
          </button>

          <button
            onClick={onOpenBatchImport}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Batch Catalogue Album Ingestion"
          >
            <Upload className="w-3 h-3 text-sky-400" />
            Batch
          </button>

          <button
            onClick={onOpenSecurityAudit}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Security Audit & Tamper Drill"
          >
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            Security
          </button>

          <button
            onClick={onOpenApi}
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Open Interactive Public API Explorer"
          >
            <Terminal className="w-3.5 h-3.5 text-sky-400" />
            API
          </button>

          <button
            onClick={onOpenDevDocs}
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-sky-300 hover:text-sky-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="Open Complete Developer Reference & Specs"
          >
            <Code2 className="w-3.5 h-3.5 text-sky-400" />
            Dev Docs
          </button>

          <button
            onClick={onOpenDocs}
            className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap"
            title="View Technical Reference & Whitepaper"
          >
            <BookOpen className="w-3.5 h-3.5 text-purple-400" />
            Whitepaper
          </button>

          <button
            onClick={onOpenTests}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono text-amber-300 hover:text-amber-200 bg-amber-950/40 border border-amber-800/60 rounded-md hover:bg-amber-900/50 transition-colors whitespace-nowrap"
            title="Run Automated QA Foundation Tests"
          >
            <PlayCircle className="w-3.5 h-3.5" />
            QA Tests
          </button>

          <button
            onClick={onOpenCloudSync}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md border transition-colors whitespace-nowrap ${
              firebaseUser
                ? 'text-sky-200 bg-sky-950/60 border-sky-700/80 hover:bg-sky-900/60'
                : 'text-slate-300 bg-slate-900 border-slate-700/80 hover:bg-slate-800'
            }`}
            title="Cloud Persistence & Multi-User RBAC Sync (Firebase Firestore)"
          >
            <Cloud className={`w-3.5 h-3.5 ${firebaseUser ? 'text-emerald-400' : 'text-sky-400'}`} />
            <span className="hidden sm:inline">{firebaseUser ? 'Cloud Synced' : 'Cloud RBAC'}</span>
          </button>

          <button
            onClick={onOpenIngest}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md shadow-sm transition-colors whitespace-nowrap"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Ingest
          </button>
        </div>
      </div>

      {/* Compact Responsive Navigation Strip for < lg Viewports */}
      <nav
        aria-label="Primary Vault Navigation"
        className="max-w-7xl mx-auto flex lg:hidden items-center gap-1.5 overflow-x-auto pt-2 mt-2 border-t border-slate-800/70 pb-0.5"
      >
        {(
          [
            { id: 'catalogue', label: 'Catalogue', icon: Music2 },
            { id: 'audio_lab', label: 'Audio Lab', icon: Activity },
            { id: 'evidence_vault', label: 'Evidence', icon: Lock },
            { id: 'certificates', label: 'Certs', icon: FileCheck2 },
            { id: 'rights_registry', label: 'Splits', icon: Layers },
            { id: 'money_ledger', label: 'Royalties', icon: DollarSign },
            { id: 'providers', label: 'Providers', icon: Server },
            { id: 'audit_trail', label: 'Audit', icon: ScrollText },
          ] as const
        ).map(item => {
          const Icon = item.icon;
          const isActive =
            currentView === item.id || (item.id === 'catalogue' && currentView === 'song_detail');
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
        <button
          onClick={onOpenGraph}
          className="px-2.5 py-1 text-xs font-mono text-sky-300 hover:text-sky-200 bg-slate-900 border border-slate-700/80 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 sm:hidden"
        >
          <Network className="w-3.5 h-3.5" />
          Graph
        </button>
        <button
          onClick={onOpenBatchImport}
          className="px-2.5 py-1 text-xs font-mono text-slate-300 hover:text-slate-100 bg-slate-900 border border-slate-700/80 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3 h-3 text-sky-400" />
          Batch
        </button>
      </nav>
    </header>
  );
};
