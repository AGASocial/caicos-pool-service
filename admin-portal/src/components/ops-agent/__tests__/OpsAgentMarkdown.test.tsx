import { render, screen } from '@testing-library/react';
import { OpsAgentMarkdown, sanitizeHref } from '@/components/ops-agent/OpsAgentMarkdown';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-internal="true" {...rest}>
      {children}
    </a>
  ),
}));

describe('sanitizeHref', () => {
  it('allows internal paths and http(s) URLs', () => {
    expect(sanitizeHref('/jobs/abc')).toBe('/jobs/abc');
    expect(sanitizeHref('https://example.com/x')).toBe('https://example.com/x');
    expect(sanitizeHref('http://example.com')).toBe('http://example.com');
  });

  it('rejects unsafe schemes and protocol-relative URLs', () => {
    expect(sanitizeHref('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHref('data:text/html,hi')).toBeUndefined();
    expect(sanitizeHref('vbscript:x')).toBeUndefined();
    expect(sanitizeHref('//evil.example')).toBeUndefined();
    expect(sanitizeHref('mailto:a@b.c')).toBeUndefined();
  });

  it('AC-4: still rejects the user: scheme (never an allowed href) and other unsafe schemes', () => {
    expect(sanitizeHref('user:11111111-1111-4111-8111-111111111111')).toBeUndefined();
    expect(sanitizeHref('USER:11111111-1111-4111-8111-111111111111')).toBeUndefined();
    expect(sanitizeHref('file:///etc/passwd')).toBeUndefined();
    expect(sanitizeHref('blob:https://example.com/x')).toBeUndefined();
  });
});

describe('OpsAgentMarkdown', () => {
  it('renders bold, lists, and an internal link', () => {
    render(
      <OpsAgentMarkdown text={'**Cooper (West)**\n\n1. first\n2. second\n\n- [**159 días**](/jobs/job-1)'} />,
    );
    expect(screen.getByText('Cooper (West)').tagName).toBe('STRONG');
    const items = screen.getAllByRole('listitem');
    expect(items.map((el) => el.textContent)).toEqual(['first', 'second', '159 días']);
    const link = screen.getByRole('link', { name: '159 días' });
    expect(link).toHaveAttribute('href', '/jobs/job-1');
    expect(link).toHaveAttribute('data-internal', 'true');
    expect(link).not.toHaveAttribute('target');
  });

  it('opens safe external links in a new tab with rel=noopener noreferrer', () => {
    render(<OpsAgentMarkdown text={'See [docs](https://example.com/help)'} />);
    const link = screen.getByRole('link', { name: 'docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/help');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).not.toHaveAttribute('data-internal');
  });

  it('does not turn unsafe hrefs into links', () => {
    render(<OpsAgentMarkdown text={'[xss](javascript:alert(1)) and [rel](//evil.example)'} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByTestId('ops-agent-markdown')).toHaveTextContent('xss');
    expect(screen.getByTestId('ops-agent-markdown')).toHaveTextContent('rel');
  });

  it('strips raw HTML so script and img tags are not in the document', () => {
    render(
      <OpsAgentMarkdown text={'Hello <script data-evil="1">alert(1)</script> and <img alt="x" src="x" onerror="alert(1)" /> world'} />,
    );
    const root = screen.getByTestId('ops-agent-markdown');
    expect(root.querySelector('script')).toBeNull();
    expect(root.querySelector('img')).toBeNull();
    expect(root).toHaveTextContent(/Hello/);
    expect(root).toHaveTextContent(/world/);
    expect(root.innerHTML.toLowerCase()).not.toContain('<script');
    expect(root.innerHTML.toLowerCase()).not.toContain('onerror');
  });

  describe('KAN-217 mention tokens (AC-4)', () => {
    const ID = '11111111-1111-4111-8111-111111111111';
    const ID2 = '22222222-2222-4222-8222-222222222222';

    it('renders a token as a chip, not a link, and never shows the raw token', () => {
      render(<OpsAgentMarkdown text={`Reassigned to @[Juan Pérez](user:${ID}).`} />);
      const root = screen.getByTestId('ops-agent-markdown');
      const chip = screen.getByTestId('mention-chip');
      expect(chip).toHaveTextContent('@Juan Pérez');
      expect(chip).toHaveAttribute('data-user-id', ID);
      expect(screen.queryByRole('link')).toBeNull();
      expect(root.querySelector('a')).toBeNull();
      expect(root.innerHTML).not.toContain('user:');
      expect(root).not.toHaveTextContent('](');
      expect(root).toHaveTextContent('Reassigned to');
    });

    it('keeps bold, lists and internal job links working around chips', () => {
      render(
        <OpsAgentMarkdown
          text={`**Open issues for** @[Juan Pérez](user:${ID})\n\n- [**Pool A**](/jobs/job-1) with @[Ana](user:${ID2})\n- second`}
        />,
      );
      expect(screen.getAllByTestId('mention-chip').map((c) => c.textContent)).toEqual(
        expect.arrayContaining([expect.stringContaining('@Juan Pérez'), expect.stringContaining('@Ana')]),
      );
      expect(screen.getByText('Open issues for').tagName).toBe('STRONG');
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
      const link = screen.getByRole('link', { name: 'Pool A' });
      expect(link).toHaveAttribute('href', '/jobs/job-1');
      expect(screen.getAllByRole('link')).toHaveLength(1);
    });

    it('renders a chip inside emphasis and a list item', () => {
      render(<OpsAgentMarkdown text={`- **@[Juan](user:${ID})** is on route`} />);
      const item = screen.getByRole('listitem');
      expect(item.querySelector('strong [data-testid="mention-chip"]')).not.toBeNull();
    });

    it('a user: link written the Markdown way is not a link, and other unsafe hrefs stay rejected', () => {
      render(<OpsAgentMarkdown text={`[click](user:${ID}) [bad](javascript:alert(1)) @[X](javascript:alert(1))`} />);
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.getByTestId('ops-agent-markdown').innerHTML).not.toContain('href');
    });

    it('does not turn bare @Name or malformed tokens into chips', () => {
      render(<OpsAgentMarkdown text={`hi @Juan and @[Juan](user:not-a-uuid)`} />);
      expect(screen.queryByTestId('mention-chip')).toBeNull();
      expect(screen.getByTestId('ops-agent-markdown')).toHaveTextContent('hi @Juan and');
    });

    it('keeps the token text inside code spans and still strips raw HTML', () => {
      render(<OpsAgentMarkdown text={`use \`@[Juan](user:${ID})\` <script>alert(1)</script>`} />);
      const root = screen.getByTestId('ops-agent-markdown');
      expect(root.querySelector('code')?.textContent).toBe(`@[Juan](user:${ID})`);
      expect(root.querySelector('script')).toBeNull();
      expect(screen.queryByTestId('mention-chip')).toBeNull();
    });
  });
});
