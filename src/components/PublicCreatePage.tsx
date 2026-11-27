import { useRef, useState } from 'react';
import { HERO_COPY } from '../constants/copy';
import type { AppRoute, AttachedChatFile, CreationMode, NavigateOptions } from '../types';
import { savePendingCreation } from '../utils/pendingCreation';
import { PromptChatbox } from './PromptChatbox';

interface PublicCreatePageProps {
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

export function PublicCreatePage({ onNavigate }: PublicCreatePageProps) {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<CreationMode>('Plan');
  const [attachedFiles, setAttachedFiles] = useState<AttachedChatFile[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = async (submittedPrompt: string, files: AttachedChatFile[]) => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    const record = await savePendingCreation({
      prompt: submittedPrompt,
      mode,
      bookType: 'General',
      attachments: files,
    });

    window.setTimeout(() => {
      setIsSubmitting(false);
      onNavigate('/signup', {
        promptDraft: submittedPrompt,
        pendingId: record.id,
        selectedPlan: null,
      });
    }, 550);
  };

  return (
    <section className="mx-auto max-w-[820px] px-5 pb-24 pt-16 sm:px-8 sm:pb-28 sm:pt-20">
      <div className="text-center">
        <h1 className="font-display mx-auto max-w-[780px] text-[2.25rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[3rem]">
          {HERO_COPY.heading}
        </h1>
        <p className="mx-auto mt-4 max-w-[540px] text-[16px] leading-[1.6] text-[#3A3A3A] dark:text-[#A1A1AA] sm:text-[18px]">
          {HERO_COPY.subheading}
        </p>
      </div>

      <div className="mx-auto mt-10 w-full max-w-[680px]">
        <PromptChatbox
          value={prompt}
          onChange={setPrompt}
          onSubmit={handleSubmit}
          placeholder={HERO_COPY.chatPlaceholder}
          minRows={4}
          autoGrow
          isSubmitting={isSubmitting}
          textareaRef={textareaRef}
          files={attachedFiles}
          onFilesChange={setAttachedFiles}
          mode={mode}
          onModeChange={setMode}
          showSuggestionChips
        />
      </div>
    </section>
  );
}
