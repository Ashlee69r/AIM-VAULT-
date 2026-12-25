import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class VaultErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('[AIM VAULT ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed && parsed.error && parsed.operationType) {
          friendlyDetail = `Cloud Vault ${parsed.operationType.toUpperCase()} blocked on ${parsed.path || 'document'}: ${parsed.error}`;
        }
      } catch {
        // Plain error message
      }

      return (
        <div className="min-h-screen bg-[#07090e] text-slate-200 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0b101c] border border-rose-800/70 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-sm font-mono font-bold uppercase tracking-wider">
                Vault Runtime Guard Triggered
              </h2>
            </div>
            <p className="text-xs font-mono text-slate-300 leading-relaxed break-words">
              {friendlyDetail}
            </p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-xs font-mono font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recover Workstation
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
