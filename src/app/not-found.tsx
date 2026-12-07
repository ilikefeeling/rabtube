import Link from 'next/link';

export default function RootNotFound() {
  return (
    <html lang="ko">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#EDF2F7',
          color: '#0B1F3A',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <main
          style={{
            background: '#fff',
            border: '2px solid #94A3B8',
            borderRadius: '16px',
            padding: '32px 28px',
            maxWidth: '400px',
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: '12px', fontWeight: 700, color: '#0F766E', margin: '0 0 8px' }}>
            404 NOT FOUND
          </p>
          <h1 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 8px' }}>
            페이지를 찾을 수 없습니다
          </h1>
          <p style={{ fontSize: '13px', color: '#516178', margin: '0 0 20px', lineHeight: 1.5 }}>
            요청하신 주소가 변경되었거나 존재하지 않습니다.
          </p>
          <Link
            href="/ko"
            style={{
              display: 'inline-block',
              padding: '10px 20px',
              borderRadius: '10px',
              backgroundColor: '#0B1F3A',
              color: '#fff',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            RabTube 홈으로 이동
          </Link>
        </main>
      </body>
    </html>
  );
}

