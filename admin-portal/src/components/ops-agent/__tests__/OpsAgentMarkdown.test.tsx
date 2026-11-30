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
});
