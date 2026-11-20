import type { Metadata } from 'next';
import { FormStepsView } from '@/components/dashboard/form-steps/form-steps-view';
import { PageHeader } from '@/components/dashboard/ui';

export const metadata: Metadata = { title: 'Form steps' };

export default function FormStepsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Form steps"
        description="How many people complete each step of the donation form (amount → details → payment shown → paid), by ad source. Anonymous: download the CSV for the weekly report."
      />
      <FormStepsView />
    </div>
  );
}
