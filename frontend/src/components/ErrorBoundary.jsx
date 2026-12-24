import React from 'react';
import { Button } from '@/components/ui';

/** Keeps the shell usable if a page fails, including when a new release has replaced its files. */
export class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex flex-col items-center justify-center text-center py-24 px-6">
        <h1 className="page-title">This page did not load</h1>
        <p className="text-sm text-slate-500 mt-2 max-w-sm">
          The app may have been updated or your connection dropped. Reload to get the latest version.
        </p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          Reload page
        </Button>
      </div>
    );
  }
}
