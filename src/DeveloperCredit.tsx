export function DeveloperCredit() {
  return (
    <div className="vs-studio-credit">
      <a href="https://vs-web-studio.de/" target="_blank" rel="noopener noreferrer">
        <img src={`${import.meta.env.BASE_URL}vs-web-studio-logo.png`} alt="" width={32} height={32} loading="lazy" decoding="async" />
        <span>Konzept und Entwicklung von<strong>VS Web Studio</strong></span>
      </a>
    </div>
  );
}
