interface FooterProps {
  made: string;
}

export function Footer({ made }: FooterProps) {
  return (
    <footer>
      <div className="line">
        <p>
          The split follows the HarnessTax paper. Updated <span className="nw">{made}</span>.
        </p>
        <p className="rights">
          <span>© 2026 HarnessTax authors</span>
          <a href="https://arxiv.org/abs/2612.05657" target="_blank" rel="noreferrer">Paper</a>
          <a href="https://github.com/HarnessTax/harnesstax" target="_blank" rel="noreferrer">GitHub</a>
        </p>
      </div>
    </footer>
  );
}
