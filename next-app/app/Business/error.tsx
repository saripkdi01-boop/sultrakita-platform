'use client';

export default function BusinessError() {
  return (
    <main className="suki-business-page">
      <div role="alert" style={{ maxWidth: 560, margin: '0 auto', padding: '64px 20px', textAlign: 'center' }}>
        <h1>Data belum bisa dimuat</h1>
        <p>Ada gangguan sementara. Coba lagi sebentar.</p>
        <button
          type="button"
          className="suki-business-button suki-business-button-dark"
          style={{ minHeight: 44 }}
          onClick={() => window.location.reload()}
        >
          Coba lagi
        </button>
      </div>
    </main>
  );
}
