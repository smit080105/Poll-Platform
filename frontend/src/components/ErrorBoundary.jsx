import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('PollWave application error', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="not-found-page">
          <h1>PollWave needs a quick refresh</h1>
          <p>An unexpected interface error occurred.</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload application
          </button>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
