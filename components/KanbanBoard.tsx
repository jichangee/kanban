"use client";

import React, { useState, useEffect } from 'react';
import { DragDropContext, DropResult, Droppable, Draggable } from '@hello-pangea/dnd';
import { Column, Task, Priority, UserSettings } from '@/types/kanban';
import ColumnComponent from '@/components/Column';
import TaskModal from '@/components/TaskModal';
import TaskCard from '@/components/TaskCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import Image from 'next/image';
import { createId } from '@paralleldrive/cuid2';
import useSWR from 'swr';
import { BoardData } from '@/app/api/kanban/board/route';
import { signOut } from 'next-auth/react';
import AIChat from '@/components/AIChat';
import { AIAction } from '@/lib/ai-service';
import { AIActionHandler } from '@/lib/ai-action-handler';

// 自动化规则类型
type AutomationRule = {
  id: string;
  name: string;
  regex: string;
  linkTemplate: string;
};

// 预设背景色（移到组件外部避免重新创建）
const presetColors = [
  '#0079bf', '#61bd4f', '#f2d600', '#ff5a5f', '#c377e0', '#344563', '#00c2e0', '#ffab4a', '#ebecf0'
];

export default function KanbanBoard() {
  // --- Data Fetching ---
  const fetcher = (url: string) => fetch(url).then((res) => res.json());
  const { data: boardData, error: boardError, isLoading: boardIsLoading, mutate: mutateBoard } = useSWR<BoardData>('/api/kanban/board', fetcher);
  const { data: automationRules, error: rulesError, isLoading: rulesIsLoading, mutate: mutateRules } = useSWR<AutomationRule[]>('/api/automations', fetcher);
  const { data: userSettings, mutate: mutateSettings } = useSWR<UserSettings>('/api/settings', fetcher);

  // The original `columns` state is now replaced by `boardData` from SWR.
  // The `setColumns` function is replaced by `mutate` from SWR.
  
  // 模态框状态
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  // 废纸篓已整合进设置面板，不再使用独立模态
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editingTask, setEditingTask] = useState<{task: Task, columnId: string} | null>(null);
  
  // 设置面板与自动化规则状态
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);

  // 背景设置相关状态（预设色已移到组件外部）
  // 使用数据库中的设置初始化状态
  const [backgroundType, setBackgroundType] = useState<'color' | 'image'>('color');
  const [backgroundColor, setBackgroundColor] = useState<string>(presetColors[0]);
  const [backgroundImage, setBackgroundImage] = useState<string>(''); // 网络图片或 base64
  // 合并到设置面板，不再单独打开背景模态框

  // 面板编辑：隐藏列与重命名
  const [hiddenColumnIds, setHiddenColumnIds] = useState<string[]>([]);
  
  // 当从数据库获取设置后，初始化本地状态
  const [settingsInitialized, setSettingsInitialized] = useState(false);
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnTitle, setEditingColumnTitle] = useState<string>('');
  const [newColumnTitle, setNewColumnTitle] = useState<string>('');

  // 可折叠分区
  const [openAutomation, setOpenAutomation] = useState(true);
  const [openBackground, setOpenBackground] = useState(true);
  const [openEditPanel, setOpenEditPanel] = useState(true);
  const [openTrash, setOpenTrash] = useState(true);
  const [openAccount, setOpenAccount] = useState(true);

  // AI对话状态
  const [isAIChatOpen, setIsAIChatOpen] = useState(false);

  // useEffect for saving to localStorage has been removed as we now fetch from the database.

  // useEffects for loading and saving automation rules from localStorage have been removed.

  // 从数据库加载背景设置
  useEffect(() => {
    if (userSettings && !settingsInitialized) {
      setBackgroundType(userSettings.backgroundType || 'color');
      setBackgroundColor(userSettings.backgroundColor || presetColors[0]);
      setBackgroundImage(userSettings.backgroundImage || '');
      setHiddenColumnIds(userSettings.hiddenColumnIds || []);
      setSettingsInitialized(true);
    }
  }, [userSettings, settingsInitialized]);

  // 保存背景设置到数据库的函数
  const saveSettingsToDb = async (settings: Partial<{
    backgroundType: 'color' | 'image';
    backgroundColor: string;
    backgroundImage: string | null;
    hiddenColumnIds: string[];
  }>) => {
    try {
      await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      mutateSettings();
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  };

  // 持久化背景设置到数据库（延迟保存，避免频繁请求）
  const saveSettingsTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  
  useEffect(() => {
    if (!settingsInitialized) return;
    
    // 清除之前的定时器
    if (saveSettingsTimeoutRef.current) {
      clearTimeout(saveSettingsTimeoutRef.current);
    }
    
    // 延迟保存到数据库
    saveSettingsTimeoutRef.current = setTimeout(() => {
      saveSettingsToDb({
        backgroundType,
        backgroundColor,
        backgroundImage: backgroundImage || null,
      });
    }, 500);
    
    return () => {
      if (saveSettingsTimeoutRef.current) {
        clearTimeout(saveSettingsTimeoutRef.current);
      }
    };
  }, [backgroundType, backgroundColor, backgroundImage, settingsInitialized]);

  // 持久化隐藏列设置到数据库
  const saveHiddenColumnsTimeoutRef = React.useRef<NodeJS.Timeout | null>(null);
  
  useEffect(() => {
    if (!settingsInitialized) return;
    
    if (saveHiddenColumnsTimeoutRef.current) {
      clearTimeout(saveHiddenColumnsTimeoutRef.current);
    }
    
    saveHiddenColumnsTimeoutRef.current = setTimeout(() => {
      saveSettingsToDb({ hiddenColumnIds });
    }, 500);
    
    return () => {
      if (saveHiddenColumnsTimeoutRef.current) {
        clearTimeout(saveHiddenColumnsTimeoutRef.current);
      }
    };
  }, [hiddenColumnIds, settingsInitialized]);

  
  const handleAddTask = async (task: Task) => {
    if (!boardData || boardData.length === 0) {
      console.error("Cannot add task: No columns available.");
      return;
    }

    const firstColumn = boardData[0];

    // Data to be sent to the API (omitting temporary client-side ID)
    const dataToSend = {
      ...task,
      columnId: firstColumn.id,
    };

    // --- Optimistic UI Update ---
    const tempTask: Task = {
      ...dataToSend,
      id: createId(), // Create a temporary, unique ID for the React key
      order: firstColumn.tasks.length, // Assume it will be added at the end
    };

    const newBoardData = boardData.map(col => {
      if (col.id === firstColumn.id) {
        return { ...col, tasks: [...col.tasks, tempTask] };
      }
      return col;
    });
    mutateBoard(newBoardData, false); // Update local data, but don't revalidate from server yet

    setIsModalOpen(false);

    // --- API Call ---
    try {
      const response = await fetch('/api/kanban/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSend),
      });

      if (!response.ok) {
        throw new Error('Failed to create task on the server');
      }

      // Trigger a revalidation to get the final state from the server
      mutateBoard(); 
    } catch (error) {
      console.error("Failed to save task:", error);
      // If the API call fails, revert the optimistic update
      mutateBoard(boardData, false); 
      // TODO: Show an error message to the user
    }
  };
  
  const deleteTask = async (columnId: string, taskId: string) => {
    if (!boardData) return;

    const trashColumn = boardData.find(col => col.title === '回收站');
    const sourceColumn = boardData.find(col => col.id === columnId);

    if (!trashColumn || !sourceColumn) {
      console.error("Source or Trash column not found!");
      // TODO: Add user-facing error
      return;
    }

    const taskToMove = sourceColumn.tasks.find(t => t.id === taskId);
    if (!taskToMove) return;

    // --- 1. Optimistic Update ---
    const newBoardData = JSON.parse(JSON.stringify(boardData));
    const sourceColFromNew = newBoardData.find((c: Column) => c.id === columnId);
    const trashColFromNew = newBoardData.find((c: Column) => c.id === trashColumn.id);
    
    const taskIndex = sourceColFromNew.tasks.findIndex((t: Task) => t.id === taskId);
    const [movedTask] = sourceColFromNew.tasks.splice(taskIndex, 1);
    trashColFromNew.tasks.push(movedTask);

    mutateBoard(newBoardData, false);

    // --- 2. Prepare API Payload ---
    const tasksToUpdate: { id: string; order: number; columnId: string }[] = [];
    
    // Add the moved task with its new column and order
    tasksToUpdate.push({ id: taskId, order: trashColFromNew.tasks.length - 1, columnId: trashColFromNew.id });

    // Add all tasks in the source column to update their order
    sourceColFromNew.tasks.forEach((task: Task, index: number) => {
      tasksToUpdate.push({ id: task.id, order: index, columnId: sourceColFromNew.id });
    });

    // --- 3. API Call ---
    try {
      const response = await fetch('/api/kanban/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tasksToUpdate),
      });

      if (!response.ok) {
        throw new Error('Server failed to move task to trash');
      }

      mutateBoard(); // Revalidate
    } catch (error) {
      console.error("Failed to move task to trash:", error);
      mutateBoard(boardData, false); // Revert on failure
    }
  };

  const restoreTask = async (taskId: string) => {
    if (!boardData) return;

    const trashColumn = boardData.find(col => col.title === '回收站');
    const destColumn = boardData[0]; // Assume the first column is the destination, e.g., 'To Do'
    
    if (!trashColumn || !destColumn) {
        console.error("Trash or destination column not found!");
        return;
    }

    const taskToMove = trashColumn.tasks.find(t => t.id === taskId);
    if (!taskToMove) return;

    // --- 1. Optimistic Update ---
    const newBoardData = JSON.parse(JSON.stringify(boardData));
    const trashColFromNew = newBoardData.find((c: Column) => c.id === trashColumn.id);
    const destColFromNew = newBoardData.find((c: Column) => c.id === destColumn.id);

    const taskIndex = trashColFromNew.tasks.findIndex((t: Task) => t.id === taskId);
    const [movedTask] = trashColFromNew.tasks.splice(taskIndex, 1);
    destColFromNew.tasks.push(movedTask);

    mutateBoard(newBoardData, false);
    // 整合进设置面板，无需单独关闭回收站模态

    // --- 2. Prepare API Payload ---
    const tasksToUpdate: { id: string; order: number; columnId: string }[] = [];

    // The restored task with its new column and order
    tasksToUpdate.push({ id: taskId, order: destColFromNew.tasks.length - 1, columnId: destColFromNew.id });

    // All remaining tasks in the trash column need their order updated
    trashColFromNew.tasks.forEach((task: Task, index: number) => {
        tasksToUpdate.push({ id: task.id, order: index, columnId: trashColFromNew.id });
    });

    // --- 3. API Call ---
    try {
        await fetch('/api/kanban/reorder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(tasksToUpdate),
        });
        mutateBoard(); // Revalidate
    } catch (error) {
        console.error("Failed to restore task:", error);
        mutateBoard(boardData, false); // Revert on failure
    }
  };

  // 切换列隐藏
  const toggleColumnHidden = (columnId: string, hide: boolean) => {
    setHiddenColumnIds(prev => {
      const next = hide ? Array.from(new Set([...prev, columnId])) : prev.filter(id => id !== columnId);
      return next;
    });
  };

  // 开始重命名列
  const startRenameColumn = (columnId: string, currentTitle: string) => {
    setEditingColumnId(columnId);
    setEditingColumnTitle(currentTitle);
  };

  // 取消重命名
  const cancelRenameColumn = () => {
    setEditingColumnId(null);
    setEditingColumnTitle('');
  };

  // 提交重命名
  const submitRenameColumn = async () => {
    if (!editingColumnId || !boardData) return;
    const newTitle = editingColumnTitle.trim();
    if (!newTitle) return;

    const original = boardData;
    const updated = boardData.map(col => col.id === editingColumnId ? { ...col, title: newTitle } : col);
    mutateBoard(updated, false);
    const idToUpdate = editingColumnId;
    cancelRenameColumn();
    try {
      const res = await fetch(`/api/kanban/columns/${idToUpdate}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      });
      if (!res.ok) throw new Error('Failed to rename column');
      mutateBoard();
    } catch (e) {
      console.error('Rename column failed', e);
      mutateBoard(original, false);
    }
  };
  
  // 新增列
  const handleCreateColumn = async () => {
    if (!boardData) return;
    const title = newColumnTitle.trim();
    if (!title) return;

    const original = boardData;
    const trash = boardData.find(c => c.title === '回收站');
    const insertIndex = trash ? original.indexOf(trash) : original.length;
    const tempId = createId();
    const optimistic = [
      ...original.slice(0, insertIndex),
      { id: tempId, title, tasks: [], hide: false },
      ...original.slice(insertIndex)
    ];
    mutateBoard(optimistic, false);
    setNewColumnTitle('');
    try {
      const res = await fetch('/api/kanban/columns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title })
      });
      if (!res.ok) throw new Error('Create column failed');
      mutateBoard();
    } catch (e) {
      console.error(e);
      mutateBoard(original, false);
    }
  };

  // 删除列（后端会把列内任务移动到回收站）
  const handleDeleteColumn = async (columnId: string) => {
    if (!boardData) return;
    const column = boardData.find(c => c.id === columnId);
    if (!column || column.title === '回收站') return;

    const original = boardData;
    const trash = boardData.find(c => c.title === '回收站');
    if (trash) {
      const newBoard = JSON.parse(JSON.stringify(boardData)) as typeof boardData;
      const trashIdx = newBoard.findIndex(c => c.id === trash.id);
      const colIdx = newBoard.findIndex(c => c.id === columnId);
      const movedTasks = newBoard[colIdx].tasks;
      newBoard[trashIdx].tasks = [...newBoard[trashIdx].tasks, ...movedTasks];
      newBoard.splice(colIdx, 1);
      mutateBoard(newBoard, false);
    } else {
      mutateBoard(boardData.filter(c => c.id !== columnId), false);
    }

    try {
      const res = await fetch(`/api/kanban/columns/${columnId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete column failed');
      mutateBoard();
    } catch (e) {
      console.error(e);
      mutateBoard(original, false);
    }
  };
  
  // 编辑任务
  const openEditModal = (columnId: string, task: Task) => {
    setEditingTask({ task, columnId });
    setModalMode('edit');
    setIsModalOpen(true);
  };
  
  const handleEditTask = async (editedTask: Task) => {
    if (!editingTask || !boardData) return;

    // --- Optimistic UI Update ---
    const newBoardData = boardData.map(column => {
      if (column.id === editingTask.columnId) {
        return {
          ...column,
          tasks: column.tasks.map(task => 
            task.id === editedTask.id ? editedTask : task
          )
        };
      }
      return column;
    });
    mutateBoard(newBoardData, false); // Update local data, don't revalidate yet

    setIsModalOpen(false);
    setEditingTask(null);

    // --- API Call ---
    try {
      const { id, ...taskData } = editedTask; // Don't send the ID in the body
      const response = await fetch(`/api/kanban/tasks/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(taskData),
      });

      if (!response.ok) {
        throw new Error('Failed to update task on the server');
      }

      mutateBoard(); // Revalidate to get final state from server
    } catch (error) {
      console.error("Failed to save edited task:", error);
      // Revert the optimistic update on failure
      mutateBoard(boardData, false); 
      // TODO: Show an error message to the user
    }
  };
  
  // 打开添加任务模态框
  const openAddModal = () => {
    setModalMode('add');
    setEditingTask(null);
    setIsModalOpen(true);
  };
  
  const onDragEnd = async (result: DropResult) => {
    const { source, destination } = result;
    if (!destination || !boardData) return;

    // Create a deep copy for mutation to prevent issues with SWR's cache
    const newBoardData = JSON.parse(JSON.stringify(boardData));

    const sourceCol = newBoardData.find((c: Column) => c.id === source.droppableId);
    const destCol = newBoardData.find((c: Column) => c.id === destination.droppableId);

    if (!sourceCol || !destCol) return;

    // --- 1. Optimistic Update ---
    const [movedTask] = sourceCol.tasks.splice(source.index, 1);
    destCol.tasks.splice(destination.index, 0, movedTask);
    
    mutateBoard(newBoardData, false); // Optimistically update the UI

    // --- 2. Prepare API Payload ---
    const tasksToUpdate: { id: string; order: number; columnId: string }[] = [];

    // Re-calculate order for all tasks in the destination column
    destCol.tasks.forEach((task: Task, index: number) => {
      tasksToUpdate.push({ id: task.id, order: index, columnId: destCol.id });
    });

    // If moved between columns, also re-calculate order for the source column
    if (source.droppableId !== destination.droppableId) {
      sourceCol.tasks.forEach((task: Task, index: number) => {
        tasksToUpdate.push({ id: task.id, order: index, columnId: sourceCol.id });
      });
    }

    // --- 3. API Call ---
    try {
      const response = await fetch('/api/kanban/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tasksToUpdate),
      });

      if (!response.ok) {
        throw new Error('Failed to reorder tasks on the server');
      }
      
      // Revalidate to ensure data is consistent with the server
      mutateBoard();

    } catch (error) {
      console.error("Failed to reorder tasks:", error);
      // Revert on failure by re-fetching original data from cache
      mutateBoard(boardData, false);
    }
  };

  const onColumnDragEnd = async (result: DropResult) => {
    const { source, destination } = result;
    if (!destination || !boardData) return;
  
    if (source.index === destination.index) return;

    const normalColumns = boardData.filter(c => c.title !== '回收站');
    const trashColumn = boardData.find(c => c.title === '回收站');

    const [movedColumn] = normalColumns.splice(source.index, 1);
    normalColumns.splice(destination.index, 0, movedColumn);

    const newBoardData = [...normalColumns];
    if (trashColumn) {
      newBoardData.push(trashColumn);
    }
  
    // Optimistically update the UI
    mutateBoard(newBoardData, false);
  
    // Prepare the data for the API call
    const columnsToUpdate = newBoardData.map((col, index) => ({
      id: col.id,
      order: index,
    }));
  
    // API Call to persist the new order
    try {
      const response = await fetch('/api/kanban/reorder/column', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(columnsToUpdate),
      });
  
      if (!response.ok) {
        const errorData = await response.json();
        console.error('Server error:', errorData);
        throw new Error('Failed to reorder columns on the server');
      }
  
      // Revalidate to get the final state from the server
      mutateBoard();
    } catch (error) {
      console.error("Failed to reorder columns:", error);
      // Revert the optimistic update on failure
      mutateBoard(boardData, false);
    }
  };


  // 自动化规则表单相关
  const [ruleForm, setRuleForm] = useState({ name: '', regex: '', linkTemplate: '' });
  const handleRuleFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRuleForm({ ...ruleForm, [e.target.name]: e.target.value });
  };
  const handleAddRule = async () => {
    if (!ruleForm.name || !ruleForm.regex || !ruleForm.linkTemplate) return;
    
    const tempId = createId();
    const newRule = { ...ruleForm, id: tempId };

    // Optimistic update
    mutateRules([...(automationRules || []), newRule], false);
    setRuleForm({ name: '', regex: '', linkTemplate: '' });

    try {
      // API Call
      await fetch('/api/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ruleForm), // Send the form data, backend will create ID
      });
      // Revalidate to get the final rule from the server (with the real ID)
      mutateRules();
    } catch (error) {
      console.error("Failed to add rule:", error);
      // Revert on failure
      mutateRules(automationRules, false);
    }
  };
  const handleDeleteRule = async (id: string) => {
    const originalRules = automationRules;
    
    // Optimistic update
    mutateRules(automationRules?.filter(r => r.id !== id), false);

    try {
      // API Call
      await fetch(`/api/automations/${id}`, { method: 'DELETE' });
      // Revalidate to ensure consistency, though optimistic update is often sufficient
      mutateRules();
    } catch (error) {
      console.error("Failed to delete rule:", error);
      // Revert on failure
      mutateRules(originalRules, false);
    }
  };
  // 开始编辑规则
  const handleStartEditRule = (rule: AutomationRule) => {
    setEditingRule(rule);
    setRuleForm({ name: rule.name, regex: rule.regex, linkTemplate: rule.linkTemplate });
  };
  const handleUpdateRule = async () => {
    if (!editingRule) return;
    if (!ruleForm.name || !ruleForm.regex || !ruleForm.linkTemplate) return;

    const originalRules = automationRules;
    const updatedRule = { ...editingRule, ...ruleForm };

    // Optimistic update
    mutateRules(automationRules?.map(r => r.id === editingRule.id ? updatedRule : r), false);
    setEditingRule(null);
    setRuleForm({ name: '', regex: '', linkTemplate: '' });

    try {
      // API Call
      await fetch(`/api/automations/${editingRule.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ruleForm),
      });
      mutateRules(); // Revalidate
    } catch (error) {
      console.error("Failed to update rule:", error);
      // Revert on failure
      mutateRules(originalRules, false);
    }
  };
  // 取消编辑
  const handleCancelEditRule = () => {
    setEditingRule(null);
    setRuleForm({ name: '', regex: '', linkTemplate: '' });
  };

  // AI动作处理函数
  const handleAIAction = async (action: AIAction): Promise<boolean> => {
    if (!boardData) {
      return false;
    }

    try {
      const success = await AIActionHandler.executeAction(action, boardData, mutateBoard);
      return success;
    } catch (error) {
      console.error('AI action failed:', error);
      return false;
    }
  };

  if (boardIsLoading) {
    return (
      <div className="w-full h-screen flex items-center justify-center">
        <div className="text-center space-y-6">
          <div className="flex justify-center">
            <div className="w-12 h-12 border-3 border-white/30 border-t-white rounded-full animate-spin" />
          </div>
          <div className="space-y-2">
            <h2 className="text-white/90 text-lg font-semibold">正在加载看板...</h2>
            <p className="text-white/60 text-sm">请稍候，我们正在为您准备最佳体验</p>
          </div>
        </div>
      </div>
    );
  }

  if (boardError) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-8 max-w-md mx-4 border border-white/20 text-center">
          <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h2 className="text-white/90 text-lg font-semibold mb-2">加载失败</h2>
          <p className="text-white/70 text-sm mb-4">看板数据加载失败，请检查网络连接后重试</p>
          <button 
            onClick={() => window.location.reload()} 
            className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium"
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!boardData) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-8 max-w-md mx-4 border border-white/20 text-center">
          <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </div>
          <h2 className="text-white/90 text-lg font-semibold mb-2">暂无数据</h2>
          <p className="text-white/70 text-sm mb-4">当前没有找到看板数据，请创建新的看板或检查权限设置</p>
          <button 
            onClick={() => window.location.reload()} 
            className="bg-white/20 hover:bg-white/30 text-white px-4 py-2 rounded-lg transition-all duration-200 font-medium"
          >
            刷新页面
          </button>
        </div>
      </div>
    );
  }
  
  return (
    <div
      className="min-h-screen"
      style={
        backgroundType === 'image' && backgroundImage
          ? { backgroundImage: `url(${backgroundImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : { background: backgroundColor }
      }
    >
      {/* 顶部导航栏 */}
      <div className="nav-glass">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500 flex items-center justify-center">
                  <Image src="/logo.svg" alt="标识" width={20} height={20} className="filter brightness-0 invert" />
                </div>
                <h1 className="text-gray-900 font-semibold text-lg">看板</h1>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsAIChatOpen(true)}
                className="flex items-center space-x-2 bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white"
              >
                <span>🤖</span>
                <span>AI助手</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIsSettingsOpen(true)}
                className="flex items-center space-x-2"
              >
                <span>⚙️</span>
                <span>设置</span>
              </Button>
              <Button
                size="sm"
                onClick={openAddModal}
                className="flex items-center space-x-2"
              >
                <span>+</span>
                <span>添加任务</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
      {/* 设置面板（合并 自动化规则 + 更换背景 + 退出登录） */}
      <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-hidden p-0">
          <DialogHeader className="p-6 border-b border-gray-200">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-lg bg-blue-500 flex items-center justify-center">
                <span className="text-white text-lg">⚙️</span>
              </div>
              <div>
                <DialogTitle className="text-gray-900 text-xl font-semibold">设置</DialogTitle>
                <p className="text-gray-500 text-sm">个性化你的看板体验</p>
              </div>
            </div>
          </DialogHeader>
          <ScrollArea className="max-h-[calc(90vh-100px)]">
            <div className="p-6 space-y-8">
              {/* 自动化规则 */}
              <section className="settings-section">
                <h3 
                  className="collapsible-header text-lg font-semibold text-gray-900 mb-4 flex items-center space-x-2 cursor-pointer" 
                  onClick={() => setOpenAutomation(v => !v)}
                >
                  <span className="text-blue-500">🔧</span>
                  <span>自动化规则</span>
                  <span className="text-gray-400 text-sm ml-auto">{openAutomation ? '▾' : '▸'}</span>
                </h3>
                <div className={`collapsible-content ${openAutomation ? 'max-h-none' : 'max-h-0'}`}>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">规则名称</label>
                      <Input name="name" value={ruleForm.name} onChange={handleRuleFormChange} className="mb-3" placeholder="如：数字转链接" />
                      <label className="block text-sm font-medium text-gray-700 mb-2">正则表达式</label>
                      <Input name="regex" value={ruleForm.regex} onChange={handleRuleFormChange} className="mb-3" placeholder="如：(\\d+)" />
                      <label className="block text-sm font-medium text-gray-700 mb-2">链接模板（用$1、$2等占位）</label>
                      <Input name="linkTemplate" value={ruleForm.linkTemplate} onChange={handleRuleFormChange} className="mb-3" placeholder="如：https://example.com/item/$1" />
                      {editingRule ? (
                        <div className="flex items-center gap-3 mt-3">
                          <Button onClick={handleUpdateRule}>保存修改</Button>
                          <Button variant="secondary" onClick={handleCancelEditRule}>取消</Button>
                        </div>
                      ) : (
                        <Button className="mt-3" onClick={handleAddRule}>添加规则</Button>
                      )}
                    </div>
                    <div className="mt-6">
                      <h4 className="font-medium text-gray-900 mb-3">已添加规则</h4>
                      <div className="max-h-60 overflow-y-auto">
                        <ul className="space-y-3">
                          {(automationRules || []).map(rule => (
                            <li key={rule.id} className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
                              <div className="flex-1">
                                <div className="font-medium text-sm text-gray-900 mb-1">{rule.name}</div>
                                <div className="text-xs text-gray-600 mb-1">正则: <code className="bg-gray-100 px-2 py-1 rounded text-blue-600">{rule.regex}</code></div>
                                <div className="text-xs text-gray-600">模板: <code className="bg-gray-100 px-2 py-1 rounded text-green-600">{rule.linkTemplate}</code></div>
                              </div>
                              <div className="flex items-center gap-2 ml-3">
                                <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-700 hover:bg-blue-50" onClick={() => handleStartEditRule(rule)}>编辑</Button>
                                <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleDeleteRule(rule.id)}>删除</Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* 更换背景 */}
              <section>
                <h3 className="text-lg font-semibold text-[#172b4d] mb-4 cursor-pointer" onClick={() => setOpenBackground(v => !v)}>更换背景 {openBackground ? '▾' : '▸'}</h3>
                {openBackground && (
                <div className="mb-4">
                  <label className="mr-4 font-medium">
                    <input
                      type="radio"
                      name="bgType"
                      checked={backgroundType === 'color'}
                      onChange={() => setBackgroundType('color')}
                    />
                    <span className="ml-1 text-black">背景色</span>
                  </label>
                  <label className="font-medium">
                    <input
                      type="radio"
                      name="bgType"
                      checked={backgroundType === 'image'}
                      onChange={() => setBackgroundType('image')}
                    />
                    <span className="ml-1 text-black">背景图片</span>
                  </label>
                </div>
                )}
                {backgroundType === 'color' && openBackground && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {presetColors.map(color => (
                      <button
                        key={color}
                        className="w-8 h-8 rounded border-2"
                        style={{ background: color, borderColor: backgroundColor === color ? '#333' : '#fff' }}
                        onClick={() => setBackgroundColor(color)}
                      />
                    ))}
                  </div>
                )}
                {backgroundType === 'image' && openBackground && (
                  <div className="space-y-2">
                    <Input
                      type="text"
                      placeholder="输入图片链接..."
                      value={backgroundImage}
                      onChange={e => setBackgroundImage(e.target.value)}
                    />
                    {backgroundImage && (
                      <img src={backgroundImage} alt="预览" className="w-full h-32 object-cover rounded mt-2" />
                    )}
                  </div>
                )}
              </section>

              {/* 编辑面板：重命名与隐藏 */}
              <section>
                <h3 className="text-lg font-semibold text-[#172b4d] mb-4 cursor-pointer" onClick={() => setOpenEditPanel(v => !v)}>编辑面板 {openEditPanel ? '▾' : '▸'}</h3>
                {openEditPanel && (
                <>
                <div className="flex items-center gap-2 mb-3">
                  <Input className="flex-1" placeholder="新建列名称" value={newColumnTitle} onChange={(e) => setNewColumnTitle(e.target.value)} />
                  <Button onClick={handleCreateColumn}>新增列</Button>
                </div>
                <DragDropContext onDragEnd={onColumnDragEnd}>
                  <Droppable droppableId="columns-editor">
                    {(provided) => (
                      <div {...provided.droppableProps} ref={provided.innerRef} className="space-y-2">
                        {boardData.filter(c => c.title !== '回收站').map((col, index) => {
                          const isHidden = hiddenColumnIds.includes(col.id);
                          const isEditing = editingColumnId === col.id;
                          return (
                            <Draggable key={col.id} draggableId={col.id} index={index}>
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.draggableProps}
                                  className={`flex items-center justify-between bg-white border rounded-lg px-4 py-3 shadow-sm ${snapshot.isDragging ? 'border-blue-500' : 'border-[#dfe1e6]'}`}
                                >
                                  <div className="flex items-center gap-3 flex-1">
                                    <div {...provided.dragHandleProps} className="cursor-grab text-gray-400 hover:text-gray-600">
                                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>
                                    </div>
                                    {isEditing ? (
                                      <Input
                                        className="w-56"
                                        value={editingColumnTitle}
                                        onChange={(e) => setEditingColumnTitle(e.target.value)}
                                        placeholder="列名称"
                                      />
                                    ) : (
                                      <span className="text-sm text-[#172b4d] font-medium">{col.title}</span>
                                    )}
                                    <label className="text-sm text-[#172b4d] flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={isHidden}
                                        onChange={(e) => toggleColumnHidden(col.id, e.target.checked)}
                                      />
                                      隐藏
                                    </label>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {isEditing ? (
                                      <>
                                        <Button size="sm" onClick={submitRenameColumn}>保存</Button>
                                        <Button size="sm" variant="secondary" onClick={cancelRenameColumn}>取消</Button>
                                      </>
                                    ) : (
                                      <>
                                        <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800 hover:bg-blue-50" onClick={() => startRenameColumn(col.id, col.title)}>重命名</Button>
                                        <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => handleDeleteColumn(col.id)}>删除</Button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              )}
                            </Draggable>
                          );
                        })}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </DragDropContext>
                </>
                )}
              </section>

              {/* 回收站（整合） */}
              <section>
                <h3 className="text-lg font-semibold text-[#172b4d] mb-2 cursor-pointer" onClick={() => setOpenTrash(v => !v)}>回收站 {openTrash ? '▾' : '▸'}</h3>
                {openTrash && (() => {
                  const trash = boardData.find(col => col.title === '回收站');
                  const tasks = trash?.tasks || [];
                  return tasks.length === 0 ? (
                    <div className="text-center py-6 bg-white border border-[#dfe1e6] rounded-lg">
                      <div className="text-4xl mb-2">🗑️</div>
                      <p className="text-sm text-[#5e6c84]">回收站是空的</p>
                    </div>
                  ) : (
                    <div className="space-y-3 max-h-[40vh] overflow-y-auto bg-white border border-[#dfe1e6] rounded-lg p-4">
                      {tasks.map(task => (
                        <div key={task.id}>
                          <TaskCard
                            task={task}
                            columnId={task.columnId}
                            onDelete={deleteTask}
                            onEdit={(_columnId: string, _task) => {}}
                            onRestore={restoreTask}
                          />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </section>

              {/* 退出登录 */}
              <section>
                <h3 className="text-lg font-semibold text-[#172b4d] mb-2 cursor-pointer" onClick={() => setOpenAccount(v => !v)}>账号 {openAccount ? '▾' : '▸'}</h3>
                {openAccount && (
                  <Button variant="destructive" onClick={() => signOut({ callbackUrl: '/auth/signin' })}>退出登录</Button>
                )}
              </section>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
      {/* 看板内容区域 */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex-1 p-6">
          <div className="flex space-x-6 overflow-x-auto pb-6">
            {boardData
              .filter(item => item.title !== '回收站')
              .filter(item => !hiddenColumnIds.includes(item.id))
              .map(column => (
              <ColumnComponent
                key={column.id}
                column={column}
                onDeleteTask={deleteTask}
                onEditTask={openEditModal}
              />
            ))}
          </div>
        </div>
      </DragDropContext>
      
      {/* 任务模态框 */}
      {isModalOpen && (
        <TaskModal
          task={editingTask?.task}
          onSave={modalMode === 'add' ? handleAddTask : handleEditTask}
          onCancel={() => {
            setIsModalOpen(false);
            setEditingTask(null);
          }}
          mode={modalMode}
        />
      )}

      {/* AI聊天组件 */}
      <AIChat
        boardData={boardData}
        onActionExecute={handleAIAction}
        isOpen={isAIChatOpen}
        onClose={() => setIsAIChatOpen(false)}
      />

    </div>
  );
}
