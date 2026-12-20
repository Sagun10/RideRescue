import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected runtime error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('RideRescue ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0c1118] flex items-center justify-center p-6 text-slate-100">
          <div className="max-w-md w-full rr-card p-6">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/30 text-red-300 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-white">
                  RideRescue encountered an error
                </h2>
                <p className="mt-1.5 text-sm text-slate-400 break-words">
                  {this.state.message}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-5 rr-btn-primary"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reload app
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
