import React, { useEffect, useState } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { useRouter } from '@tanstack/react-router';
import {
  BarChartBigIcon,
  CirclePlayIcon,
  ClipboardListIcon,
  CogIcon,
  ComputerIcon,
  DatabaseIcon,
  EyeIcon,
  FileTextIcon,
  KeyRoundIcon,
  LayersIcon,
  LockIcon,
  LogInIcon,
  LogsIcon,
  MailIcon,
  PackageIcon,
  PaletteIcon,
  PlusIcon,
  SendIcon,
  ServerIcon,
  ShieldIcon,
  Trash2Icon,
  UploadIcon,
  UserCogIcon,
  UsersIcon
} from 'lucide-react';

import { config } from '@/config';
import { useAppStore } from '@/store';
import { canCreateInCurrentGroup, canReadCurrentGroup, canStartSession } from '@/utils/group-access';

import { useSetupStateQuery } from './useSetupStateQuery';

export type NavItem = {
  /** When present, this item renders as a collapsible group rather than a link. */
  children?: NavItem[];
  disabled?: boolean;
  icon: React.ComponentType<Omit<React.SVGProps<SVGSVGElement>, 'ref'>>;
  label: string;
  /** Search params to append to the URL when navigating. */
  search?: { [key: string]: string };
  /** Identifies a group a walkthrough points at, whose label is translated and so cannot be matched. */
  testId?: string;
  /** The route to navigate to. Omitted for collapsible group headers. */
  url?: string;
};

/**
 * Generates the nav items for the current user, group, and session. This is displayed by the sidebar
 * or navbar, depending on the size of the user's device.
 *
 * @returns - a tuple consisting of an array of global and session nav items respectively
 */
export function useNavItems() {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentSession = useAppStore((store) => store.currentSession);
  const currentUser = useAppStore((store) => store.currentUser);
  const [navItems, setNavItems] = useState<NavItem[][]>([[], []]);
  const { resolvedLanguage, t } = useTranslation();
  const router = useRouter();
  const setupStateQuery = useSetupStateQuery();

  useEffect(() => {
    const ability = currentUser?.ability;
    const canReadGroup = canReadCurrentGroup({ currentGroup, currentUser });
    const canCreateRecord = canCreateInCurrentGroup('InstrumentRecord', { currentGroup, currentUser });
    const globalItems: NavItem[] = [];
    if (
      canReadGroup &&
      ability?.can('read', 'Instrument') &&
      ability.can('read', 'InstrumentRecord') &&
      ability.can('read', 'Subject') &&
      ability.can('read', 'User')
    ) {
      globalItems.push({
        icon: BarChartBigIcon,
        label: t('layout.navLinks.dashboard'),
        url: '/dashboard'
      });
    }
    // The two halves of the datahub read the same records along different axes, and are gated
    // independently: holding only one must still surface a working menu.
    const datahubItems: NavItem[] = [];
    if (ability?.can('read', 'Subject') && ability.can('read', 'InstrumentRecord')) {
      datahubItems.push({
        icon: UsersIcon,
        label: t({ en: 'Subjects', es: 'Sujetos', fr: 'Sujets' }),
        url: '/datahub/subjects'
      });
      if (ability.can('read', 'Instrument')) {
        datahubItems.push({
          icon: ClipboardListIcon,
          label: t({ en: 'Instruments', es: 'Instrumentos', fr: 'Instruments' }),
          url: '/datahub/instruments'
        });
      }
    }
    if (datahubItems.length > 0) {
      globalItems.push({
        children: datahubItems,
        icon: DatabaseIcon,
        label: t('layout.navLinks.datahub')
      });
    }
    if (ability?.can('read', 'Subject') && canCreateRecord && setupStateQuery.data.isExperimentalFeaturesEnabled) {
      globalItems.push({
        icon: UploadIcon,
        label: t(`layout.navLinks.upload`),
        url: '/upload'
      });
    }
    // The bulk page is behind an instance toggle. With it off, the group links stay exactly where
    // they were — two flat entries — so an instance that never turns this on sees no change at all.
    // With it on they collapse into one group, whose children are gated independently: bulk assignment
    // needs abilities managing a group does not, and holding only one of them must still surface it.
    const isBulkEnabled = Boolean(setupStateQuery.data.isBulkRemoteAssignmentsEnabled);
    const groupItems: NavItem[] = [];
    if (currentGroup && ability?.can('manage', 'Group')) {
      groupItems.push({
        icon: UsersIcon,
        label: t('layout.navLinks.manageGroup'),
        url: '/group/manage'
      });
      // These templates exist only to email a remote assignment link, which the gateway serves
      if (setupStateQuery.data.isMailEnabled && config.setup.isGatewayEnabled) {
        groupItems.push({
          icon: MailIcon,
          label: t({ en: 'Email Templates', es: 'Plantillas de correo', fr: 'Modèles de courriel' }),
          url: '/group/email-templates'
        });
      }
    }
    if (
      isBulkEnabled &&
      currentGroup &&
      config.setup.isGatewayEnabled &&
      canReadGroup &&
      ability?.can('create', 'Assignment') &&
      ability.can('read', 'Assignment') &&
      ability.can('read', 'Subject')
    ) {
      groupItems.push({
        children: [
          {
            icon: PlusIcon,
            label: t({ en: 'Create Assignments', es: 'Crear tareas', fr: 'Créer des tâches' }),
            search: { mode: 'create' },
            url: '/group/remote-assignments'
          },
          {
            icon: Trash2Icon,
            label: t({ en: 'Delete Assignments', es: 'Eliminar tareas', fr: 'Supprimer des tâches' }),
            search: { mode: 'delete' },
            url: '/group/remote-assignments'
          }
        ],
        icon: SendIcon,
        label: t({ en: 'Remote Assignments', es: 'Tareas remotas', fr: 'Tâches à distance' }),
        testId: 'nav-group-remote-assignments'
      });
    }
    if (groupItems.length > 0) {
      if (isBulkEnabled) {
        globalItems.push({
          children: groupItems,
          icon: UsersIcon,
          label: t({ en: 'Group Actions', es: 'Acciones del grupo', fr: 'Actions de groupe' }),
          testId: 'nav-group-group-actions'
        });
      } else {
        globalItems.push(...groupItems);
      }
    }

    const adminItems: NavItem[] = [];
    if (ability?.can('manage', 'all')) {
      adminItems.push({
        children: [
          {
            icon: LogsIcon,
            label: t('common.auditLogs'),
            url: '/admin/audit/logs'
          },
          {
            children: [
              {
                icon: UsersIcon,
                label: t({ en: 'Groups', es: 'Grupos', fr: 'Groupes' }),
                url: '/admin/groups'
              },
              {
                icon: UserCogIcon,
                label: t({ en: 'Users', es: 'Usuarios', fr: 'Utilisateurs' }),
                url: '/admin/users'
              },
              {
                icon: KeyRoundIcon,
                label: t({
                  en: 'Permission Sets',
                  es: 'Conjuntos de permisos',
                  fr: "Ensembles d'autorisations"
                }),
                url: '/admin/permission-sets'
              }
            ],
            icon: LockIcon,
            label: t({ en: 'Access', es: 'Acceso', fr: 'Accès' })
          },
          {
            children: [
              {
                icon: FileTextIcon,
                label: t({
                  en: 'Form & Interactive',
                  es: 'Formularios e interactivos',
                  fr: 'Formulaires et interactifs'
                }),
                search: { view: 'forms' },
                url: '/admin/instruments'
              },
              {
                icon: LayersIcon,
                label: t({ en: 'Series', es: 'Series', fr: 'Séries' }),
                search: { view: 'series' },
                url: '/admin/instruments'
              },
              {
                icon: PackageIcon,
                label: t({ en: 'Repositories', es: 'Repositorios', fr: 'Dépôts' }),
                url: '/admin/instrument-repos'
              }
            ],
            icon: ClipboardListIcon,
            label: t({ en: 'Instruments', es: 'Instrumentos', fr: 'Instruments' })
          },
          {
            children: [
              {
                icon: CogIcon,
                label: t({ en: 'Settings', es: 'Configuración', fr: 'Paramètres' }),
                url: '/admin/settings'
              },
              {
                children: [
                  {
                    icon: LogInIcon,
                    label: t({
                      en: 'Login Page',
                      es: 'Página de inicio de sesión',
                      fr: 'Page de connexion'
                    }),
                    url: '/admin/branding/login-page'
                  }
                ],
                icon: PaletteIcon,
                label: t({
                  en: 'Branding',
                  es: 'Imagen de marca',
                  fr: 'Image de marque'
                })
              }
            ],
            icon: ServerIcon,
            label: t({ en: 'Instance', es: 'Instancia', fr: 'Instance' })
          }
        ],
        icon: ShieldIcon,
        label: t({ en: 'Admin Panel', es: 'Panel de administración', fr: "Panneau d'administration" })
      });
    }

    const sessionItems: NavItem[] = [];
    if (canStartSession({ currentGroup, currentUser })) {
      sessionItems.push({
        disabled: currentSession !== null,
        icon: CirclePlayIcon,
        label: t('layout.navLinks.startSession'),
        url: '/session/start-session'
      });
    }
    if (canReadGroup && canCreateRecord) {
      sessionItems.push({
        disabled: currentSession === null,
        icon: ComputerIcon,
        label: t('layout.navLinks.accessibleInstruments'),
        url: '/instruments/accessible-instruments'
      });
    }
    // Remote assignment requires the gateway to be enabled, since assignments are served through it
    if (canReadGroup && ability?.can('create', 'Assignment') && config.setup.isGatewayEnabled) {
      sessionItems.push({
        disabled: currentSession === null,
        icon: SendIcon,
        label: t('layout.navLinks.remoteAssignment'),
        url: '/session/remote-assignment'
      });
    }
    if (ability?.can('read', 'Subject') && ability.can('read', 'InstrumentRecord')) {
      const to = '/datahub/subjects/$subjectId/table';
      sessionItems.push({
        disabled: currentSession === null,
        icon: EyeIcon,
        label: t('layout.navLinks.viewCurrentSubject'),
        // This is compared with the current pathname, which holds the id as the router encodes it
        url: currentSession
          ? router.buildLocation({ params: { subjectId: currentSession.subjectId }, to }).pathname
          : to
      });
    }
    setNavItems([globalItems, adminItems, sessionItems].filter((arr) => arr.length));
  }, [
    currentGroup,
    currentSession,
    currentUser,
    resolvedLanguage,
    setupStateQuery.data.isBulkRemoteAssignmentsEnabled,
    setupStateQuery.data.isExperimentalFeaturesEnabled,
    setupStateQuery.data.isMailEnabled
  ]);

  return navItems;
}
