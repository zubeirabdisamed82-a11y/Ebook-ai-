export function ProviderLogo({ providerId }: { providerId: string }) {
  switch (providerId) {
    case 'supabase':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <path
            d="M13.3 21.3c-.5.6-1.5.3-1.5-.5v-7.6H5.2c-.8 0-1.3-.9-.8-1.6L10.7 2.7c.5-.6 1.5-.3 1.5.5v7.6h6.6c.8 0 1.3.9.8 1.6l-6.3 8.9z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'paddle':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <path
            d="M7 20V5h6.5a4.5 4.5 0 0 1 0 9H7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="15.5" cy="9.5" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'resend':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <rect
            x="3"
            y="5"
            width="18"
            height="14"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="m4 7 8 6 8-6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'posthog':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <path
            d="M4 18V10m5 8V6m5 12v-5m5 5V8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'gemini':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <path
            d="M12 3c.6 4.6 4.4 8.4 9 9-4.6.6-8.4 4.4-9 9-.6-4.6-4.4-8.4-9-9 4.6-.6 8.4-4.4 9-9z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'openai':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M12 3.5v5.2m0 6.6v5.2M4.6 7.8l4.5 2.6m5.8 3.2 4.5 2.6m0-8.4-4.5 2.6m-5.8 3.2-4.5 2.6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'cloud_run':
      return (
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#0A0A0A]" fill="none" aria-hidden="true">
          <path
            d="M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.7 4 4 0 0 0 7 18z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return null;
  }
}
