import { Fragment, type ReactNode } from 'react';
import { parseMarkdown, type Inline, type MarkdownContext } from './discord-markdown';

function InlineNodes({ tokens }: { tokens: Inline[] }): ReactNode {
  return tokens.map((token, index) => {
    switch (token.kind) {
      case 'text':
        return <Fragment key={index}>{token.text}</Fragment>;
      case 'bold':
        return <strong key={index} className="font-bold"><InlineNodes tokens={token.children} /></strong>;
      case 'italic':
        return <em key={index}><InlineNodes tokens={token.children} /></em>;
      case 'underline':
        return <u key={index}><InlineNodes tokens={token.children} /></u>;
      case 'strike':
        return <s key={index}><InlineNodes tokens={token.children} /></s>;
      case 'code':
        return <code key={index} className="rounded-[4px] bg-[#1e1f22] px-1 py-px font-mono text-[0.85em]">{token.text}</code>;
      case 'mention':
        return <span key={index} className="rounded-[3px] bg-[#5865f2]/30 px-0.5 font-medium text-[#c9cdfb]">{token.text}</span>;
      case 'timestamp':
        return <span key={index} className="rounded-[3px] bg-white/[0.08] px-0.5">{token.text}</span>;
      case 'emoji':
        return <span key={index} className="text-[#949ba4]">{token.text}</span>;
      case 'link':
        return <span key={index} className="text-[#00a8fc]"><InlineNodes tokens={token.children} /></span>;
    }
  });
}

const HEADING_CLASS = { 1: 'text-[24px] leading-[1.375] font-bold mt-2', 2: 'text-[20px] leading-[1.375] font-bold mt-2', 3: 'text-[16px] leading-[1.375] font-bold mt-1' } as const;

export function DiscordMarkdown({ content, context }: { content: string; context: MarkdownContext }) {
  return (
    <div className="break-words text-[15px] leading-[1.375] text-[#dbdee1] [&>*:first-child]:mt-0">
      {parseMarkdown(content, context).map((block, index) => {
        switch (block.kind) {
          case 'heading':
            return <div key={index} className={`${HEADING_CLASS[block.level]} text-[#f2f3f5]`}><InlineNodes tokens={block.inline} /></div>;
          case 'subtext':
            return <div key={index} className="text-[12px] leading-[1.33] text-[#949ba4]"><InlineNodes tokens={block.inline} /></div>;
          case 'quote':
            return <div key={index} className="border-l-4 border-[#4e5058] pl-3"><InlineNodes tokens={block.inline} /></div>;
          case 'list':
            return (
              <ul key={index} className="ml-4 list-disc">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}><InlineNodes tokens={item} /></li>
                ))}
              </ul>
            );
          case 'blank':
            return <div key={index} className="h-[1.375em]" />;
          case 'paragraph':
            return <div key={index}><InlineNodes tokens={block.inline} /></div>;
        }
      })}
    </div>
  );
}
