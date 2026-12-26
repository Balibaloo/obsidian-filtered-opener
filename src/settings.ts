import { App, ExtraButtonComponent, Notice, PluginSettingTab, Setting, SettingDefinition, SettingDefinitionItem, requireApiVersion, setIcon } from "obsidian";
import FnOPlugin from "./main";
import { FilterSet, FolderFilterSet, NoteFilterSet } from "src";
import {BoolInputPrompt, GenericInputPrompt} from "./UI"

export interface SettingsFNO {
  pickerIndex: number;
  noteFilterSets: NoteFilterSet[];
  folderFilterSets: FolderFilterSet[];
}

export const DEFAULT_NOTE_FILTER_SET: NoteFilterSet = {
  name: "default",
  excludeNoteName: "",
  excludePathName: "",
  includeNoteName: "",
  includePathName: "",
  includeTags: "",
  excludeTags: "",
}

export const DEFAULT_FOLDER_FILTER_SET: FolderFilterSet = {
  name: "default",
  rootFolder: "/",
  includeParents: false,
  depth: 1,
  excludeFolderName: "",
  excludePathName: "",
  includeFolderName: "",
  includePathName: "",
}

export const DEFAULT_SETTINGS: SettingsFNO = {
  pickerIndex: 0,
  noteFilterSets: [DEFAULT_NOTE_FILTER_SET],
  folderFilterSets: [DEFAULT_FOLDER_FILTER_SET],
}

export class FNOSettingTab extends PluginSettingTab {
	plugin: FnOPlugin;

	constructor(app: App, plugin: FnOPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Obsidian 1.13 and later draws the tab from this list, which also puts the
	 * settings in the settings search. Older versions use display().
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const { noteFilterSets, folderFilterSets } = this.plugin.settings;

		return [
			{
				name: "Picker mode",
				desc: this.pickerModeDescription(),
				render: setting => this.drawPickerMode(setting),
			},
			{
				type: "group",
				id: "note-filter-sets",
				heading: "Note filter sets",
				items: [
					...noteFilterSets.map((filterSet, i): SettingDefinition => ({
						name: filterSet.name,
						id: `note:${filterSet.name}`,
						aliases: ["Note filter set"],
						render: setting => {
							createNoteFilterSetFromList(useRowForFilterSet(setting), noteFilterSets, i, this.saveNoteFilterSets, this.refreshNoteFilterSets);
						},
					})),
					{
						name: "Add note filter set",
						render: setting => {
							setting.setName("");
							addNoteFilterSetButton(setting, this.app, noteFilterSets, this.saveNoteFilterSets, this.refreshNoteFilterSets);
						},
					},
				],
			},
			{
				type: "group",
				id: "folder-filter-sets",
				heading: "Folder filter sets",
				items: [
					...folderFilterSets.map((filterSet, i): SettingDefinition => ({
						name: filterSet.name,
						id: `folder:${filterSet.name}`,
						aliases: ["Folder filter set"],
						render: setting => {
							createFolderFilterSetFromList(useRowForFilterSet(setting), folderFilterSets, i, this.saveFolderFilterSets, this.refreshFolderFilterSets);
						},
					})),
					{
						name: "Add folder filter set",
						render: setting => {
							setting.setName("");
							addFolderFilterSetButton(setting, this.app, folderFilterSets, this.saveFolderFilterSets, this.refreshFolderFilterSets);
						},
					},
				],
			},
		];
	}

	/** Used by Obsidian older than 1.13, see getSettingDefinitions() */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		this.drawPickerMode(
			new Setting(containerEl)
				.setName("Picker mode")
				.setDesc(this.pickerModeDescription())
		);

		new Setting(containerEl)
			.setName("Note filter sets")
			.setHeading()

		createSettingsNoteFilterSets(containerEl, this.plugin.settings.noteFilterSets, this.saveNoteFilterSets, this.refreshNoteFilterSets)

		new Setting(containerEl)
			.setName("Folder filter sets")
			.setHeading()

		createSettingsFolderFilterSets(containerEl, this.plugin.settings.folderFilterSets, this.saveFolderFilterSets, this.refreshFolderFilterSets)
	}

	private pickerModeDescription() {
		return "Picker types: " + this.plugin.pickers.map(p => `${p.name}: ${p.description}`).join(", ");
	}

	private drawPickerMode(setting: Setting) {
		const { settings } = this.plugin;

		setting.addDropdown(dropdown => {
			// add populate dropdown options
			this.plugin.pickers.forEach((picker, index) => {
				dropdown.addOption(index.toString(), picker.name)
			});

			// select current picker
			dropdown.setValue(settings.pickerIndex.toString())

			// change selected picker on change
			dropdown.onChange(async (pickerIndexString) => {
				const chosenPickerIndex: number = parseInt(pickerIndexString)
				settings.pickerIndex = chosenPickerIndex;
				await this.plugin.saveSettings();
			})
		});
	}

	private saveNoteFilterSets = async (sets: NoteFilterSet[]) => {
		this.plugin.settings.noteFilterSets = sets;
		await this.plugin.saveSettings();
	}

	private saveFolderFilterSets = async (sets: FolderFilterSet[]) => {
		this.plugin.settings.folderFilterSets = sets;
		await this.plugin.saveSettings();
	}

	private refreshNoteFilterSets = () => {
		this.plugin.createFilterSetCommands();
		this.redraw();
	}

	private refreshFolderFilterSets = () => {
		this.redraw();
	}

	/** Draws the tab again after filter sets were added, renamed or removed */
	private redraw() {
		if (requireApiVersion("1.13.0")) {
			this.update();
		} else {
			this.hide();
			this.display();
		}
	}
}

/**
 * Obsidian 1.13 and later hands each setting a row of its own and discards
 * anything drawn outside of it, so a filter set's card is drawn inside its row.
 */
function useRowForFilterSet(setting: Setting): HTMLElement {
	setting.settingEl.empty();
	setting.settingEl.addClass("fno-filter-set-row");
	return setting.settingEl;
}

/**
 * Filter set groups are collapsed by default. Sets the user has expanded are
 * remembered here (per session) so re-rendering the tab keeps them open.
 * Keys are `${kind}:${name}` since note and folder sets may share names.
 */
const expandedFilterSets = new Set<string>();
type FilterSetKind = "note" | "folder";
const filterSetKey = (kind: FilterSetKind, name: string) => `${kind}:${name}`;

/** Tooltips on these buttons need Obsidian 1.1 */
function setTooltipIfSupported(button: ExtraButtonComponent, tooltip: string): ExtraButtonComponent {
  if (requireApiVersion("1.1.0")) {
    button.setTooltip(tooltip);
  }
  return button;
}

export function addFilterSetHeader(
  containerEl: HTMLElement,
  header: string,
  description = "",
  deletable = true,
  renamable = true,
  validateSetName: (name:string, notify:boolean)=>boolean,
  saveName:(newName:string)=>Promise<void>| void,
  deleteSet:()=>Promise<void>| void,
  ):Setting{
  const filterSetHeader = new Setting(containerEl)
    .setName(header)
    .setDesc(description);
  filterSetHeader.settingEl.addClass("fno-filter-set-header");

  if (renamable){
    filterSetHeader.addExtraButton(btn => {
      setTooltipIfSupported(btn.setIcon("pencil"), "Rename").onClick(async () => {
        const newName = await GenericInputPrompt.Prompt(this.app, "New filter set name", undefined, header, true, validateSetName);

        const newNameFormatted = newName.trim()
        if (!newNameFormatted) {
          new Notice("Error: Filter Set Name cannot be blank");
          return;
        }

        await saveName(newNameFormatted);
      })
    })
  }

  if (deletable){
    filterSetHeader.addExtraButton(btn => {
      setTooltipIfSupported(btn.setIcon("trash-2"), "Delete").onClick(async () => {
        if ( await BoolInputPrompt.Prompt(this.app, `Delete ${header}?`)){
          await deleteSet();
        }
      })
    })
  }

  return filterSetHeader;
}

/**
 * Renders a collapsible card for one filter set: a clickable header with a
 * chevron, a summary of the set's rules, rename and delete buttons, and a body
 * that the caller fills with the set's inputs.
 */
function createFilterSetGroup(
  containerEl: HTMLElement,
  kind: FilterSetKind,
  name: string,
  description: string,
  deletable: boolean,
  renamable: boolean,
  validateSetName: (name:string, notify:boolean)=>boolean,
  saveName:(newName:string)=>Promise<void>| void,
  deleteSet:()=>Promise<void>| void,
): { bodyEl: HTMLElement, setSummary: (summary: string) => void } {
  const key = filterSetKey(kind, name);
  const groupEl = containerEl.createDiv({ cls: "fno-filter-set" });
  groupEl.toggleClass("is-collapsed", !expandedFilterSets.has(key));

  const header = addFilterSetHeader(groupEl, name, description, deletable, renamable, validateSetName,
    async newName => {
      // carry the expanded state over to the renamed set
      if (expandedFilterSets.delete(key)) expandedFilterSets.add(filterSetKey(kind, newName));
      await saveName(newName);
    },
    deleteSet);

  const chevron = createSpan({ cls: "fno-filter-set-chevron" });
  setIcon(chevron, "chevron-down");
  header.nameEl.prepend(chevron);

  header.settingEl.addEventListener("click", e => {
    // clicks on the rename/delete buttons must not toggle the group
    if (header.controlEl.contains(e.target as Node)) return;
    const collapsed = groupEl.hasClass("is-collapsed");
    groupEl.toggleClass("is-collapsed", !collapsed);
    if (collapsed) expandedFilterSets.add(key); else expandedFilterSets.delete(key);
  });

  // shown under the name, so a collapsed set still says what it filters
  const summaryEl = header.descEl.createDiv({ cls: "fno-filter-set-summary" });

  return {
    bodyEl: groupEl.createDiv({ cls: "fno-filter-set-body" }),
    setSummary: summary => summaryEl.setText(summary),
  };
}

function summariseNoteFilterSet(set: NoteFilterSet): string {
  const rules = [
    set.includePathName && `path: ${set.includePathName}`,
    set.excludePathName && `not path: ${set.excludePathName}`,
    set.includeNoteName && `name: ${set.includeNoteName}`,
    set.excludeNoteName && `not name: ${set.excludeNoteName}`,
    set.includeTags && `tags: ${set.includeTags}`,
    set.excludeTags && `not tags: ${set.excludeTags}`,
  ].filter(Boolean);
  return rules.length ? rules.join(" · ") : "No filters, matches every note";
}

function summariseFolderFilterSet(set: FolderFilterSet): string {
  return [
    `root: ${set.rootFolder || "/"}`,
    `depth: ${set.depth || 1}`,
    set.includeFolderName && `folder: ${set.includeFolderName}`,
    set.excludeFolderName && `not folder: ${set.excludeFolderName}`,
    set.includePathName && `path: ${set.includePathName}`,
    set.excludePathName && `not path: ${set.excludePathName}`,
    set.includeParents && "with parent folders",
  ].filter(Boolean).join(" · ");
}

type FilterInput = { value: string, onChange: (value: string) => Promise<void> | void };

/** The "Include" and "Exclude" column titles above the rows of addIncludeExcludeRow */
function addIncludeExcludeCaptions(bodyEl: HTMLElement) {
  const captions = new Setting(bodyEl);
  captions.settingEl.addClasses(["fno-filter-set-pair", "fno-filter-set-pair-captions"]);
  captions.controlEl.createSpan({ text: "Include" });
  captions.controlEl.createSpan({ text: "Exclude" });
}

/** One row for one thing to filter on: an include input and an exclude input side by side */
function addIncludeExcludeRow(bodyEl: HTMLElement, name: string, placeholder: string, include: FilterInput, exclude: FilterInput) {
  const row = new Setting(bodyEl).setName(name);
  row.settingEl.addClass("fno-filter-set-pair");
  const sides: [string, FilterInput][] = [["Include", include], ["Exclude", exclude]];
  for (const [label, side] of sides) {
    row.addText(text => {
      text.setPlaceholder(placeholder)
        .setValue(side.value)
        .onChange(v => side.onChange(v.trim()));
      text.inputEl.setAttribute("aria-label", `${label} ${name.toLowerCase()}`);
    });
  }
}

export async function makeNewFilterSet<T extends FilterSet>(
  app:App,
  defaults:T,
  filterSets: T[],
  saveFilterSets: (sets: T[]) => Promise<void> | void,
):Promise<void | string>{
  const newSetName = await GenericInputPrompt.Prompt(app, "New set name", undefined, undefined, true, (text, notify) => {
    const nameUnique = !filterSets.some(set => set.name === text.trim());
    if (!nameUnique && notify)
    new Notice("Error: Filter Set Name must be unique");
    
    const nameHasCharacters = text.trim().length > 0;
    if (!nameHasCharacters && notify)
      new Notice("Error: Filter Set Name cannot be blank");

    return nameUnique && nameHasCharacters;
  });

  const newNameFormatted = newSetName.trim()
  if (!newNameFormatted) {
    new Notice("Error: Filter Set Name cannot be blank");
    return;
  }

  const newFilterSet: T = {
    ...defaults,
    name: newNameFormatted
  };

  await saveFilterSets([...filterSets, newFilterSet]);

  return newNameFormatted;
}

export function validateFilterSetName<T extends FilterSet> (newName:string, originalName:string, filterSets:T[], notify=true) {
  const nameNotChanged = newName === originalName;
  if (nameNotChanged) return true;

  const nameUnique = !filterSets.some(set => set.name === newName.trim());
  const nameHasCharacters = newName.trim().length > 0;

  if (!nameUnique && notify)
    new Notice("Error: Filter Set Name must be unique");

  if (!nameHasCharacters && notify)
    new Notice("Error: Filter Set Name cannot be blank");

  return nameUnique && nameHasCharacters;
}

export function createSettingsNoteFilterSets(
  containerEl: HTMLElement,
  filterSets: NoteFilterSet[],
  saveFilterSets: (sets: NoteFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  filterSets.forEach((filterSet, i) => {
    createNoteFilterSetFromList(containerEl, filterSets, i, saveFilterSets, refreshDisplay)
  })

  addNoteFilterSetButton(new Setting(containerEl), this.app, filterSets, saveFilterSets, refreshDisplay)
}

/** Draws the filter set at the given index of the list, saving changes back into the list */
function createNoteFilterSetFromList(
  containerEl: HTMLElement,
  filterSets: NoteFilterSet[],
  i: number,
  saveFilterSets: (sets: NoteFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  const filterSet = filterSets[i];
  createNoteFilterSetInputs(containerEl, filterSet, "", true, true, 
    (name:string, notify:boolean)=> validateFilterSetName(name, filterSet.name, filterSets, notify),
    async set => {
    if (!set) {
      filterSets.splice(i, 1);
      await saveFilterSets(filterSets)
      refreshDisplay();
    } else {
      filterSets[i] = set;
      await saveFilterSets(filterSets)
    }
  }, refreshDisplay)
}

function addNoteFilterSetButton(
  setting: Setting,
  app: App,
  filterSets: NoteFilterSet[],
  saveFilterSets: (sets: NoteFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  setting.addButton(button => {
    button.setButtonText("Add note filter set");
    button.onClick(async () => {
      const newName = await makeNewFilterSet(app, DEFAULT_NOTE_FILTER_SET, filterSets, saveFilterSets);
      // open the freshly created set so it can be filled in right away
      if (newName) expandedFilterSets.add(filterSetKey("note", newName.toString()));
      refreshDisplay();
    })
  })
}

export function createNoteFilterSetInputs(
  containerEl: HTMLElement,
  filterSet: NoteFilterSet,
  description = "",
  deletable = true,
  renamable = true,
  validateSetName: (name:string, notify:boolean)=>boolean,
  saveSet: (set: NoteFilterSet|null) => Promise<void> | void,
  refreshDisplay: () => void,
) {

  const { bodyEl, setSummary } = createFilterSetGroup(containerEl, "note", filterSet.name, description, deletable, renamable, validateSetName, async name => {
    filterSet.name = name;
    await saveSet(filterSet);
    refreshDisplay();
  }, () => saveSet(null))

  setSummary(summariseNoteFilterSet(filterSet));
  const save = async () => {
    setSummary(summariseNoteFilterSet(filterSet));
    await saveSet(filterSet);
  };

  addIncludeExcludeCaptions(bodyEl);

  addIncludeExcludeRow(bodyEl, "Path name", "",
    { value: filterSet.includePathName, onChange: v => { filterSet.includePathName = v; return save(); } },
    { value: filterSet.excludePathName, onChange: v => { filterSet.excludePathName = v; return save(); } });

  addIncludeExcludeRow(bodyEl, "Note name", "",
    { value: filterSet.includeNoteName, onChange: v => { filterSet.includeNoteName = v; return save(); } },
    { value: filterSet.excludeNoteName, onChange: v => { filterSet.excludeNoteName = v; return save(); } });

  addIncludeExcludeRow(bodyEl, "Tags", "#Tag1, #Tag2",
    { value: filterSet.includeTags, onChange: v => { filterSet.includeTags = v; return save(); } },
    { value: filterSet.excludeTags, onChange: v => { filterSet.excludeTags = v; return save(); } });
}

export function createSettingsFolderFilterSets(
  containerEl: HTMLElement,
  filterSets: FolderFilterSet[],
  saveFilterSets: (sets: FolderFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  filterSets.forEach((filterSet, i) => {
    createFolderFilterSetFromList(containerEl, filterSets, i, saveFilterSets, refreshDisplay)
  })

  addFolderFilterSetButton(new Setting(containerEl), this.app, filterSets, saveFilterSets, refreshDisplay)
}

/** Draws the filter set at the given index of the list, saving changes back into the list */
function createFolderFilterSetFromList(
  containerEl: HTMLElement,
  filterSets: FolderFilterSet[],
  i: number,
  saveFilterSets: (sets: FolderFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  const filterSet = filterSets[i];
  createFolderFilterSetInputs(containerEl, filterSet, "", true, true, 
    (name:string, notify:boolean)=> validateFilterSetName(name, filterSet.name, filterSets, notify),
    async set => {
    if (!set) {
      filterSets.splice(i, 1);
      await saveFilterSets(filterSets)
      refreshDisplay();
    } else {
      filterSets[i] = set;
      await saveFilterSets(filterSets)
    }
  }, refreshDisplay)
}

function addFolderFilterSetButton(
  setting: Setting,
  app: App,
  filterSets: FolderFilterSet[],
  saveFilterSets: (sets: FolderFilterSet[]) => Promise<void> | void,
  refreshDisplay: () => void,
) {
  setting.addButton(button => {
    button.setButtonText("Add folder filter set");
    button.onClick(async () => {
      const newName = await makeNewFilterSet(app, DEFAULT_FOLDER_FILTER_SET, filterSets, saveFilterSets);
      // open the freshly created set so it can be filled in right away
      if (newName) expandedFilterSets.add(filterSetKey("folder", newName.toString()));
      refreshDisplay();
    })
  })
}

export function createFolderFilterSetInputs(
  containerEl: HTMLElement,
  filterSet: FolderFilterSet,
  description = "",
  deletable = true,
  renamable = true,
  validateSetName: (name:string, notify:boolean)=>boolean,
  saveSet: (set: FolderFilterSet|null) => Promise<void> | void,
  refreshDisplay: () => void,
) {

  const { bodyEl, setSummary } = createFilterSetGroup(containerEl, "folder", filterSet.name, description, deletable, renamable, validateSetName, async name => {
    filterSet.name = name;
    await saveSet(filterSet);
    refreshDisplay();
  }, () => saveSet(null))

  setSummary(summariseFolderFilterSet(filterSet));
  const save = async () => {
    setSummary(summariseFolderFilterSet(filterSet));
    await saveSet(filterSet);
  };

  new Setting(bodyEl)
  .setName("Root folder")
  .addText(text => {
    text.setPlaceholder("/")
      .setValue(filterSet.rootFolder)
      .onChange(async v => {
        filterSet.rootFolder = v.trim() || "/";
        await save();
    })
  })

  new Setting(bodyEl)
    .setName("Depth")
    .setDesc("How many folder levels below the root to search")
    .addText(text => {
      text.setValue((filterSet.depth || "").toString())
      text.setPlaceholder("1")
      text.onChange(async v => {
        const depth = parseInt(v);
        if (!depth) {
          new Notice("Error: depth must be an number")
          return;
        }

        filterSet.depth = depth || 1;
        await save();
      })
    })

  new Setting(bodyEl)
    .setName("Include parent folders")
    .setDesc("Also show folders above the target depth")
    .addToggle(toggle => {
      toggle.setValue(filterSet.includeParents)
      toggle.onChange(async v => {
        filterSet.includeParents = v;
        await save();
      })
    })

  addIncludeExcludeCaptions(bodyEl);

  addIncludeExcludeRow(bodyEl, "Folder name", "",
    { value: filterSet.includeFolderName, onChange: v => { filterSet.includeFolderName = v; return save(); } },
    { value: filterSet.excludeFolderName, onChange: v => { filterSet.excludeFolderName = v; return save(); } });

  addIncludeExcludeRow(bodyEl, "Path name", "",
    { value: filterSet.includePathName, onChange: v => { filterSet.includePathName = v; return save(); } },
    { value: filterSet.excludePathName, onChange: v => { filterSet.excludePathName = v; return save(); } });
}
