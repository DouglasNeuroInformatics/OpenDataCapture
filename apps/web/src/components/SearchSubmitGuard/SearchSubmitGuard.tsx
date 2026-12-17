import type React from 'react';

type SearchSubmitGuardProps = {
  children: React.ReactNode;
};

/**
 * Cancels the submit of any form inside it. libui's SearchBar has cancelled its own since 6.21.1, so
 * no search box needs this. It remains only because open pull requests edit the subjects page, its
 * one user: https://github.com/DouglasNeuroInformatics/OpenDataCapture/issues/2060
 */
export const SearchSubmitGuard = ({ children }: SearchSubmitGuardProps) => {
  return <div onSubmit={(event) => event.preventDefault()}>{children}</div>;
};
