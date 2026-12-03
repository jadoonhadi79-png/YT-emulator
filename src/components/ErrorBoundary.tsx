import React from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { logger } from '../core/logger';

interface ErrorBoundaryProps {
  componentName: string;
  onReturnHome?: () => void;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.log({
      level: 'error',
      category: 'runtime',
      component: this.props.componentName,
      message: error.message,
      cause: info.componentStack?.split('\n')[1]?.trim() || 'Component render failure',
      recovery: 'Restart the failing application or return to the home screen.',
      details: error.stack,
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-6 bg-slate-950 text-slate-100 text-center">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6 text-red-400" />
          </div>
          <h3 className="text-base font-semibold text-white mb-1">
            {this.props.componentName} encountered an error
          </h3>
          <p className="text-xs text-slate-400 max-w-xs mb-5 leading-relaxed">
            {this.state.errorMessage}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              onClick={this.handleReset}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart App
            </button>
            {this.props.onReturnHome && (
              <button
                onClick={this.props.onReturnHome}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                Home
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
