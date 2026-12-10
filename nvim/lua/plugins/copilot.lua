return {
  "zbirenbaum/copilot.lua",
  cmd = "Copilot",
  event = "InsertEnter",
  opts = {
    panel = { enabled = false },
    suggestion = {
      enabled = true,
      auto_trigger = true,
      debounce = 350, -- same as the old windsurf idle_delay
      -- <Tab> accepts through blink-cmp (see plugins/blink-cmp.lua)
      keymap = {
        accept = false,
        accept_word = "<M-w>",
        accept_line = "<M-l>",
        next = "<M-]>",
        prev = "<M-[>",
        dismiss = "<C-]>",
      },
    },
    filetypes = {
      markdown = false,
      yaml = true, -- copilot.lua disables yaml by default; windsurf had it on
      gitcommit = false,
      [".env"] = false,
    },
  },
  config = function(_, opts)
    require("copilot").setup(opts)

    -- Hide the ghost text while the blink-cmp menu is open
    local group = vim.api.nvim_create_augroup("CopilotBlinkCompat", { clear = true })
    vim.api.nvim_create_autocmd("User", {
      group = group,
      pattern = "BlinkCmpMenuOpen",
      callback = function()
        vim.b.copilot_suggestion_hidden = true
      end,
    })
    vim.api.nvim_create_autocmd("User", {
      group = group,
      pattern = "BlinkCmpMenuClose",
      callback = function()
        vim.b.copilot_suggestion_hidden = false
      end,
    })
  end,
}
