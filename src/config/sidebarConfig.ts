import type React from 'react';
import {
  Home,
  Building2,
  Users,
  Activity,
  History,
  Settings,
  Factory,
  GitBranch,
  Radio,
  ShieldAlert,
  ClipboardCheck,
  AlertOctagon,
  FileText,
  CheckSquare,
  BarChart3,
  UserPlus,
  FlaskConical,
  ClipboardList,
  BookOpenCheck,
  ShieldCheck,
  Layers,
  Plus,
} from 'lucide-react';
import { hasAnyPermission, hasPermission, type AnyPermission, type Role } from '@/modules/auth/rbac';

export interface SidebarNavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: AnyPermission;
  anyOf?: AnyPermission[];
}

export interface SidebarGroup {
  id: string;
  title?: string;
  items: SidebarNavItem[];
}

/**
 * Strict role-driven sidebar layout matching §2–§8.
 * Every link ALSO specifies required permissions so unauthorized menus never render.
 */
export function getSidebarGroupsForRole(role: Role): SidebarGroup[] {
  switch (role) {
    case 'SUPER_ADMIN':
      return [
        {
          id: 'platform-core',
          title: 'Platforma boshqaruvi',
          items: [
            { id: 'sa-dash', label: 'Bosh sahifa', href: '/platform/dashboard', icon: Home, permission: 'platform.manage' },
            { id: 'sa-tenants', label: 'Korxonalar', href: '/settings', icon: Building2, permission: 'platform.tenants.manage' },
            { id: 'sa-new-tenant', label: 'Korxona qo‘shish', href: '/platform/tenants/new', icon: Plus, permission: 'platform.tenants.manage' },
            { id: 'sa-mon', label: 'Tizim monitoringi', href: '/platform/dashboard#health', icon: Activity, permission: 'platform.monitoring.view' },
            { id: 'sa-logs', label: 'Platforma faoliyati tarixi', href: '/platform/dashboard#logs', icon: History, permission: 'audit.view' },
          ],
        },
      ];

    case 'COMPANY_ADMIN':
      return [
        {
          id: 'company-admin',
          title: 'Korxona ma’muriyati',
          items: [
            { id: 'ca-dash', label: 'Bosh sahifa', href: '/company/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'ca-profile', label: 'Korxona, sex va liniyalar', href: '/settings', icon: Building2, permission: 'company.manage' },
            { id: 'ca-users', label: 'Xodimlar & Rollar', href: '/settings#users', icon: Users, permission: 'users.view' },
            { id: 'ca-hr', label: 'Yangi xodim (Kadrlar)', href: '/hr/onboarding', icon: UserPlus, permission: 'users.create' },
            { id: 'ca-iot', label: 'IoT qurilmalar', href: '/iot', icon: Radio, permission: 'devices.manage' },
            { id: 'ca-backup', label: 'Zaxira nusxalar (Backup)', href: '/settings#backups', icon: Layers, permission: 'backups.manage' },
            { id: 'ca-logs', label: 'Xavfsizlik & Audit loglari', href: '/reports#audit', icon: ShieldCheck, permission: 'audit.view' },
          ],
        },
      ];

    case 'DIRECTOR':
      return [
        {
          id: 'director-exec',
          title: 'Rahbar nazorati',
          items: [
            { id: 'dir-dash', label: 'Bosh sahifa', href: '/director/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'dir-iot', label: 'Umumiy monitoring', href: '/iot', icon: Radio, permission: 'monitoring.view' },
            { id: 'dir-prod', label: 'Mahsulotlar va partiyalar', href: '/production/products', icon: Factory, permission: 'production.view' },
            { id: 'dir-haccp', label: 'HACCP holati', href: '/haccp/ccp', icon: ClipboardCheck, permission: 'haccp.view' },
            { id: 'dir-lab', label: 'Laboratoriya va hujjatlar', href: '/documents', icon: FlaskConical, permission: 'laboratory.view' },
            { id: 'dir-dev', label: 'Og‘ishlar va tasdiqlash', href: '/deviations', icon: AlertOctagon, permission: 'deviations.view' },
            { id: 'dir-rep', label: 'Hisobotlar (PDF / Excel)', href: '/reports', icon: BarChart3, permission: 'reports.view' },
          ],
        },
      ];

    case 'HACCP_MANAGER':
      return [
        {
          id: 'hm-prod',
          title: 'Ishlab chiqarish va HACCP',
          items: [
            { id: 'hm-dash', label: 'Bosh sahifa', href: '/haccp/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'hm-guide', label: 'HACCP qo‘llanmasi', href: '/guide', icon: BookOpenCheck, permission: 'haccp.view' },
            { id: 'hm-team', label: 'HACCP jamoasi', href: '/haccp/team', icon: Users, permission: 'haccp.view' },
            { id: 'hm-prod', label: 'Mahsulot va partiyalar', href: '/production/products', icon: Factory, permission: 'production.view' },
            { id: 'hm-flow', label: 'Texnologik jarayonlar', href: '/production/flows', icon: GitBranch, permission: 'production.view' },
            { id: 'hm-haz', label: 'Xavflar tahlili', href: '/haccp/hazards', icon: ShieldAlert, permission: 'haccp.view' },
            { id: 'hm-ccp', label: 'CCP / OPRP va limitlar', href: '/haccp/ccp', icon: ClipboardCheck, permission: 'ccp.manage' },
          ],
        },
        {
          id: 'hm-ops',
          title: 'Monitoring, CAPA va Audit',
          items: [
            { id: 'hm-iot', label: 'IoT va monitoring', href: '/iot', icon: Radio, permission: 'iot.view' },
            { id: 'hm-mon', label: 'Monitoring natijalari', href: '/monitoring/manual', icon: ClipboardList, permission: 'monitoring.view' },
            { id: 'hm-dev', label: 'Og‘ishlar va choralar', href: '/deviations', icon: AlertOctagon, permission: 'deviations.view' },
            { id: 'hm-ver', label: 'Verifikatsiya va audit', href: '/verification', icon: CheckSquare, permission: 'verification.view' },
            { id: 'hm-docs', label: 'Hujjatlar va Lab', href: '/documents', icon: FileText, permission: 'documents.view' },
            { id: 'hm-rep', label: 'Hisobotlar va eksport', href: '/reports', icon: BarChart3, permission: 'reports.view' },
          ],
        },
      ];

    case 'LAB_STAFF':
      return [
        {
          id: 'lab-main',
          title: 'Laboratoriya bo‘limi',
          items: [
            { id: 'lab-dash', label: 'Bosh sahifa', href: '/laboratory/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'lab-tests', label: 'Laboratoriya tahlillari', href: '/documents', icon: FlaskConical, permission: 'laboratory.view' },
            { id: 'lab-tasks', label: 'Mening vazifalarim', href: '/laboratory/dashboard#tasks', icon: CheckSquare, permission: 'tasks.view' },
            { id: 'lab-rep', label: 'Laboratoriya hisobotlari', href: '/reports', icon: BarChart3, permission: 'reports.view' },
          ],
        },
      ];

    case 'OPERATOR':
      return [
        {
          id: 'op-main',
          title: 'Ishlab chiqarish posti',
          items: [
            { id: 'op-dash', label: 'Bosh sahifa', href: '/operator/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'op-entry', label: 'O‘lchov kiritish', href: '/monitoring/manual', icon: Plus, permission: 'monitoring.create' },
            { id: 'op-tasks', label: 'Mening vazifalarim', href: '/operator/dashboard#tasks', icon: CheckSquare, permission: 'tasks.view' },
            { id: 'op-records', label: 'Mening yozuvlarim', href: '/monitoring/manual#history', icon: ClipboardList, permission: 'monitoring.view' },
            { id: 'op-issue', label: 'Muammo haqida xabar', href: '/deviations', icon: AlertOctagon, permission: 'deviations.report' },
          ],
        },
      ];

    case 'AUDITOR':
      return [
        {
          id: 'aud-main',
          title: 'Tekshiruv (Faqat o‘qish)',
          items: [
            { id: 'aud-dash', label: 'Bosh sahifa', href: '/auditor/dashboard', icon: Home, permission: 'dashboard.view' },
            { id: 'aud-docs', label: 'Audit uchun hujjatlar', href: '/documents', icon: FileText, permission: 'documents.view' },
            { id: 'aud-haz', label: 'Xavflar tahlili', href: '/haccp/hazards', icon: ShieldAlert, permission: 'haccp.view' },
            { id: 'aud-ccp', label: 'CCP va OPRP yozuvlari', href: '/haccp/ccp', icon: ClipboardCheck, permission: 'haccp.view' },
            { id: 'aud-mon', label: 'Monitoring tarixi', href: '/monitoring/manual', icon: ClipboardList, permission: 'monitoring.view' },
            { id: 'aud-dev', label: 'Og‘ishlar va choralar', href: '/deviations', icon: AlertOctagon, permission: 'deviations.view' },
            { id: 'aud-ver', label: 'Verifikatsiya dalillari', href: '/verification', icon: CheckSquare, permission: 'verification.view' },
            { id: 'aud-hist', label: 'O‘zgarishlar tarixi', href: '/reports', icon: History, permission: 'audit.view' },
          ],
        },
      ];
  }
}

export function filterGroupsByPermissions(role: Role): SidebarGroup[] {
  return getSidebarGroupsForRole(role)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.permission) return hasPermission(role, item.permission);
        if (item.anyOf) return hasAnyPermission(role, item.anyOf);
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}

const ROUTE_PERMISSION_MAP: Array<{ prefix: string; roles?: Role[]; anyOf: AnyPermission[] }> = [
  { prefix: '/platform/dashboard', roles: ['SUPER_ADMIN'], anyOf: ['platform.manage'] },
  { prefix: '/platform/tenants', roles: ['SUPER_ADMIN'], anyOf: ['platform.tenants.manage'] },
  { prefix: '/company/dashboard', roles: ['COMPANY_ADMIN'], anyOf: ['company.manage'] },
  { prefix: '/director/dashboard', roles: ['DIRECTOR'], anyOf: ['dashboard.view'] },
  { prefix: '/haccp/dashboard', roles: ['HACCP_MANAGER'], anyOf: ['haccp.view'] },
  { prefix: '/laboratory/dashboard', roles: ['LAB_STAFF'], anyOf: ['laboratory.view'] },
  { prefix: '/operator/dashboard', roles: ['OPERATOR'], anyOf: ['monitoring.create'] },
  { prefix: '/auditor/dashboard', roles: ['AUDITOR'], anyOf: ['audit.evidence.view'] },
  { prefix: '/hr/onboarding', roles: ['COMPANY_ADMIN'], anyOf: ['users.create'] },
  { prefix: '/production/', anyOf: ['production.view'] },
  { prefix: '/haccp/team', anyOf: ['haccp.view'] },
  { prefix: '/haccp/hazards', anyOf: ['haccp.view'] },
  { prefix: '/haccp/ccp', anyOf: ['haccp.view', 'ccp.manage'] },
  { prefix: '/guide', anyOf: ['haccp.view'] },
  { prefix: '/iot', anyOf: ['iot.view', 'devices.manage'] },
  { prefix: '/monitoring/manual', anyOf: ['monitoring.create', 'monitoring.view'] },
  { prefix: '/deviations', anyOf: ['deviations.view', 'deviations.report'] },
  { prefix: '/documents', anyOf: ['documents.view', 'laboratory.view'] },
  { prefix: '/verification', anyOf: ['verification.view'] },
  { prefix: '/reports', roles: ['COMPANY_ADMIN', 'DIRECTOR', 'HACCP_MANAGER', 'LAB_STAFF', 'AUDITOR'], anyOf: ['reports.view', 'audit.view'] },
  { prefix: '/settings', roles: ['SUPER_ADMIN', 'COMPANY_ADMIN'], anyOf: ['platform.manage', 'company.manage', 'users.view', 'backups.manage'] },
];

export function isRouteAuthorized(pathname: string, role: Role): boolean {
  if (pathname === '/dashboard' || pathname === '/403') return true;
  const clean = pathname.split('#')[0];
  const rule = ROUTE_PERMISSION_MAP.find((r) => clean === r.prefix || clean.startsWith(r.prefix));
  if (!rule) return true;
  if (rule.roles && !rule.roles.includes(role)) return false;
  return hasAnyPermission(role, rule.anyOf);
}
