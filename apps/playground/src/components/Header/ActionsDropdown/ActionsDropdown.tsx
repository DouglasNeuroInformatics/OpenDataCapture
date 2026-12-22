import React, { useState } from 'react';

import { Button, DropdownMenu } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { EllipsisVerticalIcon } from 'lucide-react';

import { useAppStore } from '@/store';

import { DeleteInstrumentDialog } from './DeleteInstrumentDialog';
import { LoginDialog } from './LoginDialog';
import { RestoreDefaultsDialog } from './RestoreDefaultsDialog';
import { StorageUsageDialog } from './StorageUsageDialog';
import { UploadBundleDialog } from './UploadBundleDialog';
import { UserSettingsDialog } from './UserSettingsDialog';

export const ActionsDropdown = () => {
  const [showUserSettingsDialog, setShowUserSettingsDialog] = useState(false);
  const [showDeleteInstrumentDialog, setShowDeleteInstrumentDialog] = useState(false);
  const [showRestoreDefaultsDialog, setShowRestoreDefaultsDialog] = useState(false);
  const [showUploadBundleDialog, setShowUploadBundleDialog] = useState(false);
  const [showLoginDialog, setShowLoginDialog] = useState(false);
  const [showStorageUsageDialog, setShowStorageUsageDialog] = useState(false);

  const selectedInstrument = useAppStore((store) => store.selectedInstrument);
  const { t } = useTranslation();

  return (
    <React.Fragment>
      <DropdownMenu>
        <DropdownMenu.Trigger asChild>
          <Button
            aria-label={t({ en: 'More Actions', fr: "Plus d'actions" })}
            className="h-9 w-9"
            size="icon"
            variant="outline"
          >
            <EllipsisVerticalIcon />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item asChild>
            <a
              className="flex w-full cursor-pointer items-center disabled:cursor-not-allowed disabled:opacity-50"
              href={__GITHUB_REPO_URL__}
              rel="noreferrer"
              target="_blank"
            >
              <span>GitHub</span>
            </a>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild onSelect={() => setShowLoginDialog(true)}>
            <button className="w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" type="button">
              {t({ en: 'Login', fr: 'Se connecter' })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild onSelect={() => setShowUploadBundleDialog(true)}>
            <button className="w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" type="button">
              {t({ en: 'Upload Bundle', fr: 'Téléverser le paquet' })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild onSelect={() => setShowUserSettingsDialog(true)}>
            <button className="w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" type="button">
              {t({ en: 'User Settings', fr: 'Paramètres utilisateur' })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild onSelect={() => setShowStorageUsageDialog(true)}>
            <button className="w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50" type="button">
              {t({ en: 'Storage Usage', fr: 'Utilisation du stockage' })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item asChild onSelect={() => setShowDeleteInstrumentDialog(true)}>
            <button
              className="w-full cursor-pointer text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
              disabled={selectedInstrument.category !== 'Saved'}
              type="button"
            >
              {t({ en: 'Delete Instrument', fr: "Supprimer l'instrument" })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild onSelect={() => setShowRestoreDefaultsDialog(true)}>
            <button
              className="w-full cursor-pointer text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
              type="button"
            >
              {t({ en: 'Restore Defaults', fr: 'Restaurer les paramètres par défaut' })}
            </button>
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Label className="text-muted-foreground text-xs font-normal">
            {t({ en: 'ODC Version', fr: 'Version ODC' })} {__APP_VERSION__}
          </DropdownMenu.Label>
        </DropdownMenu.Content>
      </DropdownMenu>
      <UserSettingsDialog isOpen={showUserSettingsDialog} setIsOpen={setShowUserSettingsDialog} />
      <DeleteInstrumentDialog isOpen={showDeleteInstrumentDialog} setIsOpen={setShowDeleteInstrumentDialog} />
      <RestoreDefaultsDialog isOpen={showRestoreDefaultsDialog} setIsOpen={setShowRestoreDefaultsDialog} />
      <UploadBundleDialog
        isOpen={showUploadBundleDialog}
        setIsOpen={setShowUploadBundleDialog}
        onLoginRequired={() => {
          setShowUploadBundleDialog(false);
          setShowLoginDialog(true);
        }}
      />
      <LoginDialog isOpen={showLoginDialog} setIsOpen={setShowLoginDialog} />
      <StorageUsageDialog isOpen={showStorageUsageDialog} setIsOpen={setShowStorageUsageDialog} />
    </React.Fragment>
  );
};
