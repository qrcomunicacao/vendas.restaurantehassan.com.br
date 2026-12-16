import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeBR, formatIntegerBR } from '../lib/format';
import type { PublicUser, UserRole } from '../types';

interface UsersViewProps {
  token: string;
  currentUser: PublicUser;
  onAuthRefreshed: (nextToken: string, nextUser: PublicUser) => void;
  onAuthExpired: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  manager: 'Gerente (Importa CSV)',
  viewer: 'Visualizador (Leitura)',
};

export const UsersView: React.FC<UsersViewProps> = ({
  token,
  currentUser,
  onAuthRefreshed,
  onAuthExpired,
}) => {
  const isAdmin = currentUser.role === 'admin';

  // User list state (admin only)
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(isAdmin);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersNotice, setUsersNotice] = useState<string | null>(null);

  // Create user form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('manager');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Inline password reset & delete confirmation
  const [resetTargetId, setResetTargetId] = useState<number | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  // Change own password
  const [currentPassword, setCurrentPassword] = useState('');
  const [ownNewPassword, setOwnNewPassword] = useState('');
  const [ownConfirmPassword, setOwnConfirmPassword] = useState('');
  const [changingOwn, setChangingOwn] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [ownSuccess, setOwnSuccess] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    setUsersError(null);
    try {
      const res = await api.getUsers(token);
      setUsers(res.users);
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 401) {
        onAuthExpired();
        return;
      }
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao carregar usuários.'
      );
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdmin, token, onAuthExpired]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsersError(null);
    setUsersNotice(null);

    if (newPassword.length < 12) {
      setUsersError('A senha do novo usuário deve ter pelo menos 12 caracteres.');
      return;
    }

    setCreating(true);
    try {
      const res = await api.createUser(token, {
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      setUsers((prev) => [...prev, res.user]);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('manager');
      setShowCreateForm(false);
      setUsersNotice(`Usuário "${res.user.name}" cadastrado com sucesso.`);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao criar usuário.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (user: PublicUser, role: UserRole) => {
    if (role === user.role) return;
    setUsersError(null);
    setUsersNotice(null);
    setBusyUserId(user.id);
    try {
      const res = await api.updateUser(token, user.id, { role });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      setUsersNotice(`Perfil de "${res.user.name}" atualizado para ${ROLE_LABELS[role]}.`);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao alterar perfil.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleActive = async (user: PublicUser) => {
    setUsersError(null);
    setUsersNotice(null);
    setBusyUserId(user.id);
    try {
      const res = await api.updateUser(token, user.id, { active: !user.active });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      setUsersNotice(
        res.user.active
          ? `Acesso de "${res.user.name}" reativado.`
          : `Acesso de "${res.user.name}" desativado.`
      );
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao atualizar status.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetUserPassword = async (user: PublicUser) => {
    setUsersError(null);
    setUsersNotice(null);
    if (resetPasswordValue.length < 12) {
      setUsersError('A nova senha deve ter no mínimo 12 caracteres.');
      return;
    }
    setBusyUserId(user.id);
    try {
      const res = await api.updateUser(token, user.id, {
        password: resetPasswordValue,
      });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? res.user : u)));
      setResetTargetId(null);
      setResetPasswordValue('');
      setUsersNotice(`Senha de "${res.user.name}" redefinida e sessões antigas encerradas.`);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao redefinir senha.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDeleteUser = async (user: PublicUser) => {
    setUsersError(null);
    setUsersNotice(null);
    setBusyUserId(user.id);
    try {
      await api.deleteUser(token, user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setDeleteConfirmId(null);
      setUsersNotice(`Usuário "${user.name}" removido do sistema.`);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Erro ao excluir usuário.'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnError(null);
    setOwnSuccess(null);

    if (ownNewPassword.length < 12) {
      setOwnError('A nova senha deve ter no mínimo 12 caracteres.');
      return;
    }
    if (ownNewPassword !== ownConfirmPassword) {
      setOwnError('A confirmação da nova senha não confere.');
      return;
    }

    setChangingOwn(true);
    try {
      const res = await api.changePassword(token, {
        currentPassword,
        newPassword: ownNewPassword,
      });
      onAuthRefreshed(res.token, res.user);
      setCurrentPassword('');
      setOwnNewPassword('');
      setOwnConfirmPassword('');
      setOwnSuccess('Sua senha foi alterada e todas as sessões anteriores foram encerradas.');
    } catch (err) {
      setOwnError(
        err instanceof Error ? err.message : 'Não foi possível alterar sua senha.'
      );
    } finally {
      setChangingOwn(false);
    }
  };

  const activeUsersCount = users.filter((u) => u.active).length;
  const adminUsersCount = users.filter((u) => u.role === 'admin' && u.active).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            {isAdmin ? 'Gestão de usuários e segurança' : 'Minha conta e senha'}
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            {isAdmin
              ? 'Cadastre operadores, gerencie permissões por perfil e controle o acesso ao painel.'
              : 'Atualize sua senha de acesso regularmente para manter sua conta protegida.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={loadingUsers}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#57534E] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingUsers ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {showCreateForm ? 'Fechar formulário' : 'Novo usuário'}
            </button>
          </div>
        )}
      </div>

      {isAdmin && (
        <>
          {/* KPI strip for team overview */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl grid grid-cols-3 divide-x divide-[#E5DFD5]">
            <div className="p-4 sm:p-5">
              <span className="text-xs text-[#78716C] block">Cadastrados</span>
              <span className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#1C1917]">
                {formatIntegerBR(users.length)}
              </span>
            </div>
            <div className="p-4 sm:p-5">
              <span className="text-xs text-[#78716C] block">Ativos</span>
              <span className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#15803D]">
                {formatIntegerBR(activeUsersCount)}
              </span>
            </div>
            <div className="p-4 sm:p-5">
              <span className="text-xs text-[#78716C] block">Administradores</span>
              <span className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#B45309]">
                {formatIntegerBR(adminUsersCount)}
              </span>
            </div>
          </section>

          {usersError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-sm text-[#991B1B]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{usersError}</span>
            </div>
          )}

          {usersNotice && (
            <div className="flex items-start gap-2.5 p-4 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl text-sm text-[#166534]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{usersNotice}</span>
            </div>
          )}

          {/* Create User Form */}
          {showCreateForm && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
              <div className="border-b border-[#E5DFD5] pb-3 flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#B45309]" />
                <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                  Cadastrar novo usuário
                </h2>
              </div>

              <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label htmlFor="new-user-name" className="block text-xs font-medium text-[#44403C] mb-1.5">
                    Nome
                  </label>
                  <input
                    id="new-user-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="new-user-email" className="block text-xs font-medium text-[#44403C] mb-1.5">
                    E-mail
                  </label>
                  <input
                    id="new-user-email"
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="operador@empresa.com.br"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="new-user-role" className="block text-xs font-medium text-[#44403C] mb-1.5">
                    Perfil de acesso
                  </label>
                  <select
                    id="new-user-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
                  >
                    <option value="admin">Administrador (Total)</option>
                    <option value="manager">Gerente (Importa CSV e vê painel)</option>
                    <option value="viewer">Visualizador (Somente leitura)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-user-pass" className="block text-xs font-medium text-[#44403C] mb-1.5">
                    Senha inicial (mín. 12)
                  </label>
                  <input
                    id="new-user-pass"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 12 caracteres"
                    className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {creating ? 'Salvando...' : 'Criar conta'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Mobile-First Cards (< md) + Desktop Table (>= md) */}
          <section className="space-y-3 md:hidden">
            {loadingUsers ? (
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 text-center text-sm text-[#78716C]">
                Carregando usuários...
              </div>
            ) : (
              users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isBusy = busyUserId === u.id;
                return (
                  <article
                    key={u.id}
                    className="bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-[#1C1917] truncate">
                          {u.name} {isSelf ? '(você)' : ''}
                        </p>
                        <p className="text-xs text-[#78716C] truncate">{u.email}</p>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          u.active ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {u.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-xs text-[#57534E]">
                      <div>
                        <span className="text-[#78716C] block mb-1">Perfil de acesso</span>
                        <select
                          aria-label={`Perfil de ${u.name}`}
                          disabled={isSelf || isBusy}
                          value={u.role}
                          onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                          className="w-full min-h-[44px] px-3 py-2 text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg disabled:opacity-60"
                        >
                          <option value="admin">Administrador</option>
                          <option value="manager">Gerente (Importa CSV)</option>
                          <option value="viewer">Visualizador (Leitura)</option>
                        </select>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span>Último acesso</span>
                        <span className="font-mono tabular-nums">
                          {u.last_login_at ? formatDateTimeBR(u.last_login_at) : 'Nunca entrou'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5DFD5]">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setResetTargetId(resetTargetId === u.id ? null : u.id);
                          setResetPasswordValue('');
                        }}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[#B45309]" />
                        Redefinir senha
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(u)}
                            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#57534E] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
                          >
                            {u.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Desativar
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-[#15803D]" />
                                Reativar
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setDeleteConfirmId(deleteConfirmId === u.id ? null : u.id)
                            }
                            className="min-h-[44px] inline-flex items-center justify-center px-3 py-2 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg cursor-pointer"
                            aria-label={`Excluir ${u.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    {resetTargetId === u.id && (
                      <div className="pt-2 border-t border-[#E5DFD5] flex flex-col gap-2">
                        <input
                          type="password"
                          minLength={12}
                          value={resetPasswordValue}
                          onChange={(e) => setResetPasswordValue(e.target.value)}
                          placeholder="Nova senha (mín. 12 caracteres)"
                          className="w-full min-h-[44px] px-3 py-2 text-base bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleResetUserPassword(u)}
                          className="min-h-[44px] px-4 py-2 text-xs font-medium text-white bg-[#B45309] rounded-lg"
                        >
                          Salvar nova senha
                        </button>
                      </div>
                    )}

                    {deleteConfirmId === u.id && (
                      <div className="pt-2 border-t border-[#FECACA] flex items-center justify-between gap-2 text-xs text-[#991B1B]">
                        <span>Confirmar exclusão permanente?</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="min-h-[40px] px-3 py-1.5 bg-white border border-[#E5DFD5] text-[#57534E] rounded-lg"
                          >
                            Não
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteUser(u)}
                            className="min-h-[40px] px-3 py-1.5 bg-[#B91C1C] text-white rounded-lg"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>

          <section className="hidden md:block bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#57534E] text-xs">
                  <tr>
                    <th className="py-3 px-4 font-medium">Usuário</th>
                    <th className="py-3 px-4 font-medium">Perfil</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Último acesso</th>
                    <th className="py-3 px-4 font-medium text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5]">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[#78716C]">
                        Carregando usuários...
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isSelf = u.id === currentUser.id;
                      const isBusy = busyUserId === u.id;
                      return (
                        <React.Fragment key={u.id}>
                          <tr className="hover:bg-[#FAF8F5]">
                            <td className="py-3 px-4">
                              <span className="font-medium text-[#1C1917] block">
                                {u.name} {isSelf ? '(você)' : ''}
                              </span>
                              <span className="text-xs text-[#78716C]">{u.email}</span>
                            </td>
                            <td className="py-3 px-4">
                              <select
                                aria-label={`Perfil de ${u.name}`}
                                disabled={isSelf || isBusy}
                                value={u.role}
                                onChange={(e) =>
                                  void handleRoleChange(u, e.target.value as UserRole)
                                }
                                className="px-2.5 py-1.5 text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg disabled:opacity-60"
                              >
                                <option value="admin">Administrador</option>
                                <option value="manager">Gerente (Importa CSV)</option>
                                <option value="viewer">Visualizador (Leitura)</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 text-xs font-medium">
                              <span className={u.active ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                                {u.active ? 'Ativo' : 'Inativo'}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#57534E]">
                              {u.last_login_at
                                ? formatDateTimeBR(u.last_login_at)
                                : 'Nunca entrou'}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setResetTargetId(resetTargetId === u.id ? null : u.id);
                                    setResetPasswordValue('');
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg cursor-pointer"
                                >
                                  Redefinir senha
                                </button>
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleToggleActive(u)}
                                      className="px-2.5 py-1.5 text-xs font-medium text-[#57534E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg cursor-pointer"
                                    >
                                      {u.active ? 'Desativar' : 'Reativar'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setDeleteConfirmId(
                                          deleteConfirmId === u.id ? null : u.id
                                        )
                                      }
                                      className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] border border-transparent hover:border-[#FECACA] rounded-lg cursor-pointer"
                                      aria-label={`Excluir ${u.name}`}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>

                          {resetTargetId === u.id && (
                            <tr className="bg-[#FAF8F5]">
                              <td colSpan={5} className="py-3 px-4">
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  <span className="text-xs text-[#57534E]">
                                    Nova senha para <strong>{u.name}</strong>:
                                  </span>
                                  <input
                                    type="password"
                                    minLength={12}
                                    value={resetPasswordValue}
                                    onChange={(e) => setResetPasswordValue(e.target.value)}
                                    placeholder="Mínimo 12 caracteres"
                                    className="px-3 py-1.5 text-xs bg-white border border-[#E5DFD5] rounded-lg w-60"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setResetTargetId(null)}
                                    className="px-3 py-1.5 text-xs text-[#57534E] bg-white border border-[#E5DFD5] rounded-lg cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleResetUserPassword(u)}
                                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer"
                                  >
                                    Salvar senha
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}

                          {deleteConfirmId === u.id && (
                            <tr className="bg-[#FEF2F2]">
                              <td colSpan={5} className="py-3 px-4">
                                <div className="flex items-center justify-end gap-3 text-xs text-[#991B1B]">
                                  <span>
                                    Confirmar exclusão permanente de <strong>{u.email}</strong>?
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteConfirmId(null)}
                                    className="px-3 py-1.5 bg-white border border-[#E5DFD5] text-[#57534E] rounded-lg cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteUser(u)}
                                    className="px-3.5 py-1.5 bg-[#B91C1C] text-white font-medium rounded-lg cursor-pointer"
                                  >
                                    Confirmar exclusão
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Own account & password update card */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD5] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#B45309]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                Alterar minha senha
              </h2>
              <p className="text-xs text-[#78716C]">
                Conta conectada: {currentUser.name} ({currentUser.email}) · Perfil{' '}
                {ROLE_LABELS[currentUser.role]}
              </p>
            </div>
          </div>
        </div>

        {ownError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-sm text-[#991B1B]"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{ownError}</span>
          </div>
        )}

        {ownSuccess && (
          <div className="flex items-start gap-2.5 p-3.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-sm text-[#166534]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{ownSuccess}</span>
          </div>
        )}

        <form onSubmit={handleChangeOwnPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="own-current" className="block text-xs font-medium text-[#44403C] mb-1.5">
              Senha atual
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="own-current"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Digite sua senha atual"
                className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="own-new" className="block text-xs font-medium text-[#44403C] mb-1.5">
              Nova senha (mín. 12 caracteres)
            </label>
            <input
              id="own-new"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={ownNewPassword}
              onChange={(e) => setOwnNewPassword(e.target.value)}
              placeholder="Mínimo 12 caracteres"
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="own-confirm" className="block text-xs font-medium text-[#44403C] mb-1.5">
              Confirmar nova senha
            </label>
            <input
              id="own-confirm"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
              value={ownConfirmPassword}
              onChange={(e) => setOwnConfirmPassword(e.target.value)}
              placeholder="Repita a nova senha"
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            />
          </div>

          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={changingOwn}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-[#1C1917] hover:bg-[#44403C] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {changingOwn ? 'Atualizando senha...' : 'Atualizar minha senha'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
