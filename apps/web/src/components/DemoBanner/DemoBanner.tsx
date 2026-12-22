import { snakeToCamelCase } from '@douglasneuroinformatics/libjs';
import { Card, Dialog, Table, Tooltip } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { DEMO_USERS } from '@opendatacapture/demo';
import { Logo } from '@opendatacapture/react-core';
import type { $LoginCredentials } from '@opendatacapture/schemas/auth';
import { InfoIcon, LogInIcon } from 'lucide-react';

type DemoBannerProps = {
  onLogin: (credentials: $LoginCredentials) => void;
};

export const DemoBanner = ({ onLogin }: DemoBannerProps) => {
  const { t } = useTranslation();
  return (
    <Dialog defaultOpen>
      <div className="flex w-full items-center justify-center bg-sky-700 leading-tight text-white">
        <div className="container py-1.5">
          <div className="flex flex-col items-center justify-between lg:flex-row">
            <div className="my-1 flex items-center gap-3">
              <InfoIcon className="hidden h-5 w-5 lg:block" />
              <p className="text-center text-sm font-medium lg:text-left">{t('auth.demo.welcome')}</p>
            </div>
            <Dialog.Trigger asChild>
              <button
                className="my-1.5 w-full max-w-md rounded-md border border-sky-400 px-2.5 py-1.5 text-sm font-medium hover:bg-sky-600 hover:shadow-lg lg:w-auto"
                type="button"
              >
                {t('auth.demo.learnMore')}
              </button>
            </Dialog.Trigger>
          </div>
        </div>
      </div>
      <Dialog.Content
        className="w-[calc(100%-1rem)] max-w-150 px-2.5 sm:px-6"
        data-testid="demo-dialog"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
        }}
      >
        <div className="mb-4 flex h-12 items-center px-1" data-testid="demo-dialog-branding">
          <Logo className="h-full w-auto" variant="auto" />
          <span className="ml-3 text-xl font-semibold tracking-tight whitespace-nowrap text-slate-700 dark:text-slate-300">
            Open Data Capture
          </span>
        </div>
        <Dialog.Header className="w-full px-1 whitespace-break-spaces">
          <Dialog.Title className="mb-2">{t('auth.demo.info')}</Dialog.Title>
          <Dialog.Description className="text-left text-xs text-pretty sm:text-sm">
            {t('auth.demo.summary')}
          </Dialog.Description>
        </Dialog.Header>
        <Card className="text-muted-foreground w-full overflow-hidden rounded-md text-xs tracking-tighter sm:tracking-tight">
          <Table className="overflow-x-scroll">
            <Table.Header>
              {/* Only a body row is clickable, so cancel the hover highlight `Table.Row` applies by default. */}
              <Table.Row className="hover:bg-transparent">
                <Table.Head className="text-foreground p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                  {t('auth.demo.username')}
                </Table.Head>
                <Table.Head className="text-foreground p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                  {t('auth.demo.groups')}
                </Table.Head>
                <Table.Head className="text-foreground p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                  {t('auth.demo.role')}
                </Table.Head>
                <Table.Head className="text-foreground p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm" />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {DEMO_USERS.map((user) => (
                <Table.Row
                  className="cursor-pointer"
                  key={user.username}
                  onClick={() => onLogin({ password: user.password, username: user.username })}
                >
                  <Table.Cell className="p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">{user.username}</Table.Cell>
                  <Table.Cell className="p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                    {user.groupNames.map((name) => (
                      <p key={name}>{name}</p>
                    ))}
                  </Table.Cell>
                  <Table.Cell className="p-3 px-2.5 text-xs sm:px-3.5 sm:text-sm">
                    {t(`common.${snakeToCamelCase(user.basePermissionLevel!)}`)}
                  </Table.Cell>
                  <Table.Cell className="p-3 px-2.5 sm:px-3.5">
                    {/* The trigger carries no handler: its click bubbles to the row, so pointer and
                        keyboard reach `onLogin` by the one path. */}
                    <Tooltip delayDuration={500}>
                      <Tooltip.Trigger
                        aria-label={t('auth.demo.useCredentials')}
                        className="h-9 w-9"
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <LogInIcon />
                      </Tooltip.Trigger>
                      <Tooltip.Content side="bottom">
                        <p>{t('auth.demo.useCredentials')}</p>
                      </Tooltip.Content>
                    </Tooltip>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </Card>
      </Dialog.Content>
    </Dialog>
  );
};
